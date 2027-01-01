/** One live call at a time, and what happens in which order when it changes: the old call hangs up, its channel closes,
 *  the new call's opens, the hold music of the old one stops. All of it in the tick of the click. With the app's own
 *  hub, session and hold music; the server, the microphone, the sound and the clock are fakes. */
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
} from "bun:test";
import type { Reading } from "../web/lib/cell.svelte";
import { holdMusic } from "../web/features/call/holdMusic";
import {
  callHub,
  releaseCallChannel,
  setCallChannel,
  type CallChannel,
} from "../web/features/call/hub";
import type { CallSession } from "../web/features/call/session";
import { incomingRing, ringNotice } from "../web/features/call/ring";

const now = <T>(value: Reading<T>) => value.peek();
const ME = "ana@example.com";
/** What happened, in order. */
let log: string[] = [];
const said = () => log.splice(0);

class Sound {
  src = "";
  volume = 1;
  ended = false;
  static blocked = false;
  async play() {
    if (Sound.blocked) throw new Error("no click yet");
    log.push("music plays");
  }
  pause() {
    log.push("music stops");
  }
  addEventListener() {}
}
class Connection {
  localDescription = { sdp: "" };
  addTransceiver() {
    return {
      mid: "1",
      sender: {
        getParameters: () => ({ encodings: [] }),
        replaceTrack: async () => {},
      },
    };
  }
  createOffer = async () => ({ type: "offer", sdp: "" });
  setLocalDescription = async () => {};
  setRemoteDescription = async () => {};
  close() {
    log.push("connection closes");
  }
}
const answers: Record<string, () => object> = {
  join: () => ({ session: `s${++joins}` }),
  tracks: () => ({ sessionDescription: { type: "answer", sdp: "" } }),
  leave: () => ({ ok: true }),
  close: () => ({ ok: true }),
  records: () => ({
    songs: [
      { slug: "samba", title: "Samba", artist: "Ana", duration: 100, hue: 1 },
    ],
  }),
};
let joins = 0;
const fakes: Record<string, unknown> = {
  Audio: Sound,
  RTCPeerConnection: Connection,
  AudioContext: undefined,
  document: {
    visibilityState: "visible",
    addEventListener() {},
    removeEventListener() {},
  },
  fetch: async (input: string | Request) => {
    const url = typeof input === "string" ? input : input.url,
      step = new URL(url, "http://chat.test").pathname.split("/").at(-1)!;
    if (step === "leave") log.push(`server: ${url.split("/").at(-3)} left`);
    return Response.json(answers[step]!());
  },
  // The clock of the music and of the call's reports: a job runs when a test lets the time pass.
  setTimeout: (run: () => void, ms = 0) => {
    jobs.set(++ids, { at: time + ms, run });
    return ids;
  },
  clearTimeout: (id: number) => void jobs.delete(id),
  setInterval: () => 0,
  clearInterval() {},
};
let time = 0,
  ids = 0;
const jobs = new Map<number, { at: number; run: () => void }>();
const page = globalThis as unknown as Record<string, unknown>;
const real = Object.keys(fakes).map((name) => [name, page[name]] as const),
  media = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
/** What a server or a promise answers, without the clock. */
const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((done) => setImmediate(done));
};
async function pass(ms: number) {
  const end = time + ms;
  for (;;) {
    const next = [...jobs]
      .filter(([, job]) => job.at <= end)
      .sort((a, b) => a[1].at - b[1].at)[0];
    if (!next) break;
    jobs.delete(next[0]);
    time = next[1].at;
    next[1].run();
    await settle();
  }
  time = end;
}

/** The room's word when its channel starts: it can answer at once. */
let onStart:
  ((room: string, events: Parameters<CallChannel>[1]) => void) | undefined;
const channel: CallChannel = (room, events) => ({
  start() {
    log.push(`channel ${room} opens`);
    onStart?.(room, events);
  },
  dispose: () => void log.push(`channel ${room} closes`),
  send: () => true,
});
beforeAll(() => {
  Object.assign(page, fakes);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      enumerateDevices: async () => [],
      getUserMedia: async () => {
        log.push("microphone asked");
        const track = {
          kind: "audio",
          enabled: true,
          onended: null,
          getSettings: () => ({}),
          stop: () => void log.push("microphone off"),
        };
        return { getTracks: () => [track], getAudioTracks: () => [track] };
      },
    },
  });
  setCallChannel(channel);
});
afterAll(() => {
  releaseCallChannel(channel);
  for (const [name, value] of real)
    if (value === undefined) Reflect.deleteProperty(page, name);
    else page[name] = value;
  if (media) Object.defineProperty(navigator, "mediaDevices", media);
  else Reflect.deleteProperty(navigator, "mediaDevices");
});

const hub = () => callHub();
const music = () => now(holdMusic().state);
const phase = (call: CallSession) => now(call.state).phase;
/** In the call of a room, alone. */
async function alone(room: string) {
  const call = hub().session(room, { title: () => room.toUpperCase() });
  call.join();
  await settle();
  expect(phase(call)).toBe("in");
  call.setPeers([{ email: ME, session: `s${joins}`, tracks: [] }] as never, ME);
  return call;
}
beforeEach(() => {
  holdMusic();
  log = [];
});
afterEach(() => {
  onStart = undefined;
  Sound.blocked = false;
  now(hub().live)?.session.leave();
  jobs.clear();
});

test("another room's call hangs up this one first, and its music stops", async () => {
  const first = await alone("a");
  await pass(13_000);
  expect(music().playing).toBe(true);
  expect(said()).toEqual([
    "channel a opens",
    "microphone asked",
    "music plays",
  ]);
  const second = hub().session("b", { title: () => "B" });
  second.join();
  // No wait: all of it is done when the click returns.
  expect(said()).toEqual([
    "server: a left",
    "microphone off",
    "connection closes",
    "channel a closes",
    "channel b opens",
    "music stops",
    "microphone asked",
  ]);
  expect(phase(first)).toBe("idle");
  expect(now(hub().live)).toMatchObject({ room: "b", title: "B" });
  expect(now(hub().live)!.session).toBe(second);
  expect(music()).toMatchObject({ playing: false, song: null });
  expect(hub().isLive(first)).toBe(false);
  await settle();
  expect(phase(second)).toBe("in");
  // The old call's late word does not touch the new one.
  first.leave();
  expect(hub().isLive(second)).toBe(true);
  expect(said()).toEqual([]);
});

test("a hang-up closes the channel, and then the music stops", async () => {
  const call = await alone("c");
  await pass(13_000);
  said();
  call.leave();
  expect(said()).toEqual([
    "server: c left",
    "microphone off",
    "connection closes",
    "channel c closes",
    "music stops",
  ]);
  expect(now(hub().live)).toBeNull();
});

test("a call that the room ends while its channel opens: nobody is left in it", async () => {
  onStart = (_room, events) => events.onRemoved();
  const call = hub().session("d");
  call.join();
  expect(phase(call)).toBe("idle");
  expect(now(hub().live)).toBeNull();
  expect(music()).toMatchObject({ playing: false, waiting: false });
  // The music's own stop is not in the list: it has a sound to stop only after the first song.
  expect(said().filter((what) => what !== "music stops")).toEqual([
    "channel d opens",
    "channel d closes",
    "microphone asked",
  ]);
});

test("the music waits while I am alone, and stops with the first person who comes", async () => {
  const call = await alone("e");
  expect(music().waiting).toBe(true);
  await pass(9_000);
  expect(music().song).toBeNull();
  await pass(4_000);
  expect(music()).toMatchObject({ playing: true, waiting: false });
  const two = [ME, "bia@example.com"].map((email, i) => ({
    email,
    session: i ? "x" : `s${joins}`,
    tracks: [],
  }));
  call.setPeers(two as never, ME);
  expect(music().playing).toBe(false);
  await pass(600);
  expect(said().at(-1)).toBe("music stops");
  call.setPeers(two.slice(0, 1) as never, ME);
  expect(music().waiting).toBe(true);
});

test("the browser kept the page silent: any change in the call makes the music wait and try again", async () => {
  Sound.blocked = true;
  const call = await alone("f");
  await pass(13_000);
  expect(music()).toMatchObject({ playing: false, waiting: false });
  Sound.blocked = false;
  await pass(60_000);
  expect(music().playing).toBe(false);
  call.toggleMute();
  expect(music().waiting).toBe(true);
  await pass(13_000);
  expect(music().playing).toBe(true);
});

test("a room's view that closes: its call goes on, and is forgotten after the hang-up", async () => {
  const call = await alone("g");
  hub().release("g", call);
  expect(hub().isLive(call)).toBe(true);
  hub().retitle("g", "Another title");
  expect(now(hub().live)?.title).toBe("Another title");
  expect(hub().session("g")).toBe(call);
  hub().release("g", call);
  call.leave();
  expect(hub().session("g")).not.toBe(call);
});

test("one ring at a time, and only its own room stops it", () => {
  const until = Date.now() + 30_000;
  ringNotice({ book: "dm1", from: "bia@example.com", until });
  ringNotice({ book: "dm2", from: "caio@example.com", until, name: "Caio" });
  expect(now(incomingRing)).toMatchObject({ book: "dm2", name: "Caio" });
  ringNotice({ book: "dm1" });
  expect(now(incomingRing)?.book).toBe("dm2");
  ringNotice({ book: "dm2" });
  expect(now(incomingRing)).toBeNull();
});
