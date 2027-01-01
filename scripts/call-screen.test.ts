/** A shared screen belongs to the call where the person pressed share. When that call is over, or does not take it, its
 *  picture and its sound go off, and it never passes to a later call. */
import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import { get } from "svelte/store";
import type { CallApi } from "../web/features/call/callApi";
import { createCallSession } from "../web/features/call/session";

/** Fake streams: never the machine's own screen or microphone. `end` is the browser that stops the track. */
type Track = {
  kind: string;
  readyState: string;
  enabled: boolean;
  onended: (() => void) | null;
  getSettings(): { deviceId: string };
  stop(): void;
};
function fakeStream(...kinds: string[]) {
  const tracks = kinds.map((kind): Track => {
    const track: Track = {
      kind,
      readyState: "live",
      enabled: true,
      onended: null,
      getSettings: () => ({ deviceId: kind }),
      stop: () => void (track.readyState = "ended"),
    };
    return track;
  });
  return {
    tracks,
    live: () => tracks.filter((track) => track.readyState === "live").length,
    /** The browser's own "stop sharing": every track ends, and then the page hears of it. */
    end() {
      for (const track of tracks) track.stop();
      for (const track of tracks) track.onended?.();
    },
    stream: {
      getTracks: () => tracks,
      getVideoTracks: () => tracks.filter((track) => track.kind === "video"),
      getAudioTracks: () => tracks.filter((track) => track.kind === "audio"),
    } as unknown as MediaStream,
  };
}
const settle = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
  await new Promise((done) => setTimeout(done, 0));
  for (let i = 0; i < 30; i++) await Promise.resolve();
};

/** One answer of a fake, given when the test wants. */
type Ask<T> = {
  give(value: T): Promise<void>;
  fail(error: Error): Promise<void>;
};
function asks<T>() {
  const list: Ask<T>[] = [];
  const ask = () =>
    new Promise<T>((resolve, reject) =>
      list.push({
        give: (value) => (resolve(value), settle()),
        fail: (error) => (reject(error), settle()),
      }),
    );
  return { list, ask };
}
let pickers: ReturnType<typeof asks<MediaStream>>;
let cleanings: ReturnType<typeof asks<{ track: object; stop(): void }>>;
mock.module("../web/features/call/denoise", () => ({
  denoise: () => cleanings.ask(),
}));

class Connection {
  connectionState = "connected";
  localDescription = { sdp: "" };
  closed = false;
  mids = 0;
  addTransceiver() {
    return {
      mid: String(++this.mids),
      sender: {
        getParameters: () => ({ encodings: [] }),
        replaceTrack: async () => {},
      },
    };
  }
  createOffer = async () => ({ type: "offer", sdp: "" });
  setLocalDescription = async () => {};
  async setRemoteDescription() {
    if (this.closed) throw new Error("closed");
  }
  close() {
    this.closed = true;
  }
}
const names = ["RTCPeerConnection", "document", "AudioContext"] as const;
const page = globalThis as unknown as Record<string, unknown>;
const kept = names.map((name) => [name, page[name]] as const);
const devices = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
beforeEach(() => {
  pickers = asks();
  cleanings = asks();
  page.RTCPeerConnection = Connection;
  page.document = {
    visibilityState: "visible",
    addEventListener() {},
    removeEventListener() {},
  };
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      enumerateDevices: async () => [],
      getUserMedia: async () => fakeStream("audio").stream,
      getDisplayMedia: () => pickers.ask(),
    },
  });
});
afterEach(() => {
  for (const [name, value] of kept)
    if (value === undefined) Reflect.deleteProperty(page, name);
    else page[name] = value;
  if (devices) Object.defineProperty(navigator, "mediaDevices", devices);
  else Reflect.deleteProperty(navigator, "mediaDevices");
});

const taken = { sessionDescription: { type: "answer", sdp: "" } };
/** A call of two people. `answer` answers each request to send a part of a screen. */
function room(answer: (name: string) => Promise<unknown> = async () => taken) {
  const sent: string[] = [],
    closed: string[][] = [];
  let sessions = 0;
  const api = {
    join: async () => `s${++sessions}`,
    leave: async () => {},
    close: async (_room: string, _session: string, mids: string[]) =>
      void closed.push(mids),
    tracks: async (_room: string, body: { push?: { name: string }[] }) => {
      const name = body.push?.[0]?.name ?? "";
      if (!name.startsWith("screen")) return taken;
      sent.push(name);
      return answer(name);
    },
  } as unknown as CallApi;
  const call = createCallSession(
    "sala",
    api,
    () => true,
    () => "main",
  );
  const people = (...sessionsIn: string[]) =>
    call.setPeers(
      sessionsIn.map((session) => ({
        email: session === "other" ? "bia@example.com" : "ana@example.com",
        session,
        tracks: [],
      })) as never,
      "ana@example.com",
    );
  return {
    call,
    sent,
    closed,
    people,
    view: () => get(call.state),
    async join() {
      call.join();
      await settle();
      expect(get(call.state).phase).toBe("in");
      people(`s${sessions}`, "other");
      await settle();
    },
  };
}
/** In a call, with share pressed. */
async function asked(answer?: (name: string) => Promise<unknown>) {
  const here = room(answer);
  await here.join();
  here.call.share();
  await settle();
  return here;
}
const why = (here: ReturnType<typeof room>) => here.view().notice?.why ?? "";

test("a share goes to the call with its sound, and stopping it turns both off", async () => {
  const here = await asked();
  const screen = fakeStream("video", "audio");
  await pickers.list[0]!.give(screen.stream);
  expect(here.view().sharing).toBe(true);
  expect(here.sent).toEqual(["screen", "screenaudio"]);
  expect(screen.live()).toBe(2);
  here.call.stopShare();
  expect(screen.live()).toBe(0);
  expect(why(here)).toBe("");
  // And another one starts.
  here.call.share();
  const second = fakeStream("video");
  await pickers.list[1]!.give(second.stream);
  expect(here.view().sharing).toBe(true);
  // The first screen's late "ended" is not about this one.
  screen.tracks[0]!.onended?.();
  expect(second.live()).toBe(1);
  here.call.leave();
  expect(second.live()).toBe(0);
});

test("the call is over when the picker answers", async () => {
  const here = await asked();
  here.call.leave();
  const screen = fakeStream("video", "audio");
  await pickers.list[0]!.give(screen.stream);
  expect(screen.live()).toBe(0);
  expect(here.sent).toEqual([]);
  // No call, so nothing waits to be said when the room opens again.
  expect(why(here)).toBe("");
});

test("a screen chosen for the call before never passes to the next one", async () => {
  const here = await asked();
  here.call.leave();
  // The old picker does not hold the new call back.
  await here.join();
  const old = fakeStream("video", "audio");
  await pickers.list[0]!.give(old.stream);
  expect(old.live()).toBe(0);
  expect(here.sent).toEqual([]);
  expect(here.view().sharing).toBe(false);
  expect(why(here)).toBe("failed");
  // The new call's own share works, also with the answer of an old one in the middle.
  here.call.share();
  const mine = fakeStream("video");
  await pickers.list[1]!.give(mine.stream);
  expect(here.view().sharing).toBe(true);
  expect(mine.live()).toBe(1);
  here.call.leave();
});

test("leaving while the call answers turns the picture and the sound off at once", async () => {
  for (const step of ["screen", "screenaudio"]) {
    const sfu = asks<unknown>();
    const here = await asked((name) =>
      name === step ? sfu.ask() : Promise.resolve(taken),
    );
    const screen = fakeStream("video", "audio");
    await pickers.list.at(-1)!.give(screen.stream);
    expect(screen.live()).toBe(2);
    here.call.leave();
    expect(screen.live()).toBe(0);
    await here.join();
    await sfu.list[0]!.give(taken);
    expect(here.view().sharing).toBe(false);
    expect(here.view().error).toBe("");
    here.call.leave();
  }
});

test("a call that does not take the screen turns it off and says so", async () => {
  for (const answer of [
    async () => ({}),
    async () => {
      throw new Error("call tracks 500");
    },
  ]) {
    const here = await asked(answer);
    const screen = fakeStream("video", "audio");
    await pickers.list.at(-1)!.give(screen.stream);
    expect(screen.live()).toBe(0);
    expect(here.view().sharing).toBe(false);
    expect(why(here)).toBe("failed");
    // The person is still in the call: "could not join" would be false.
    expect(here.view().error).toBe("");
    // The same again is said again: a new notice.
    const first = here.view().notice;
    here.call.share();
    await pickers.list.at(-1)!.give(fakeStream("video").stream);
    expect(why(here)).toBe("failed");
    expect(here.view().notice).not.toBe(first);
    here.call.leave();
  }
  const here = await asked(async () => "limit");
  const screen = fakeStream("video", "audio");
  await pickers.list.at(-1)!.give(screen.stream);
  expect(screen.live()).toBe(0);
  expect([here.view().limit, why(here)]).toEqual([true, ""]);
  here.call.leave();
});

test("a closed picker says nothing; a screen that cannot be read says so", async () => {
  const here = await asked();
  await pickers.list[0]!.fail(new DOMException("closed", "NotAllowedError"));
  expect(why(here)).toBe("");
  here.call.share();
  await pickers.list[1]!.fail(new DOMException("busy", "NotReadableError"));
  expect(why(here)).toBe("failed");
  here.call.leave();
});

test("a second press with the picker open, or while the call answers, does nothing", async () => {
  const sfu = asks<unknown>();
  const here = await asked(() => sfu.ask());
  here.call.share();
  expect(pickers.list).toHaveLength(1);
  const screen = fakeStream("video");
  await pickers.list[0]!.give(screen.stream);
  here.call.share();
  expect(pickers.list).toHaveLength(1);
  await sfu.list[0]!.give(taken);
  expect(here.view().sharing).toBe(true);
  expect(screen.live()).toBe(1);
  here.call.leave();
});

test('the browser\'s own "stop sharing" while the call answers stops the share', async () => {
  const sfu = asks<unknown>();
  const here = await asked((name) =>
    name === "screen" ? sfu.ask() : Promise.resolve(taken),
  );
  const screen = fakeStream("video", "audio");
  await pickers.list[0]!.give(screen.stream);
  screen.end();
  await sfu.list[0]!.give(taken);
  expect(here.view().sharing).toBe(false);
  expect(here.view().own).toBeNull();
  // The others do not wait for its picture, and the sound was never sent.
  expect(here.sent).toEqual(["screen"]);
  expect(here.closed).toEqual([["2"]]);
  expect(why(here)).toBe("");
  // The next share is a new one.
  here.call.share();
  expect(pickers.list).toHaveLength(2);
  here.call.leave();
});

test("everybody left while the picker was open, or while the call answers", async () => {
  const sfu = asks<unknown>();
  const here = await asked(() => sfu.ask());
  here.people("s1");
  const first = fakeStream("video", "audio");
  await pickers.list[0]!.give(first.stream);
  expect([first.live(), why(here)]).toEqual([0, "alone"]);
  here.people("s1", "other");
  here.call.share();
  const second = fakeStream("video", "audio");
  await pickers.list[1]!.give(second.stream);
  here.people("s1");
  expect([second.live(), why(here)]).toEqual([0, "alone"]);
  await sfu.list[0]!.give(taken);
  expect(here.view().sharing).toBe(false);
  here.call.leave();
});

test("noise suppression that is ready after the call is stopped", async () => {
  page.AudioContext = class {};
  const here = room();
  here.call.join();
  await settle();
  let stops = 0;
  const cleaner = { track: {}, stop: () => void stops++ };
  here.call.leave();
  await cleanings.list[0]!.give(cleaner);
  expect(stops).toBe(1);
});
