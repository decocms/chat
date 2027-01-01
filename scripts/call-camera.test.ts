/** No camera stays on: of all the cameras that the browser gave, only the one in use is "live". */
import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import type { CallApi } from "../web/features/call/callApi";
import { createCameraPreview } from "../web/features/call/camera/cameraPreview.svelte";
import { createCallSession } from "../web/features/call/session";

// The browser build of Svelte, as scripts/svelte-modules.ts compiles our rune modules.
const {
  effect_root: effectRoot,
  flush,
  state,
  get,
  set,
} = await import("svelte/internal/client");

/** Fake streams: never the machine's own camera. */
function fakeStream(kind: string, id: string) {
  const track = {
    kind,
    readyState: "live",
    enabled: true,
    onended: null,
    getSettings: () => ({ deviceId: id }),
    stop: () => void (track.readyState = "ended"),
  };
  const of = (wanted: string) => (kind === wanted ? [track] : []);
  return {
    id,
    getTracks: () => [track],
    getVideoTracks: () => of("video"),
    getAudioTracks: () => of("audio"),
  } as unknown as MediaStream;
}
const live = (streams: readonly MediaStream[]) =>
  streams.flatMap((one) =>
    one.getTracks().filter((track) => track.readyState === "live"),
  ).length;

type Ask = {
  id: string;
  give(): Promise<MediaStream>;
  refuse(): Promise<void>;
};
let asks: Ask[] = [],
  cameras: MediaStream[] = [],
  blurs: MediaStream[] = [],
  waitForBlur: Promise<void> | undefined;
const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
  await new Promise((done) => setTimeout(done, 0));
  flush();
};
mock.module("../web/features/call/blur", () => ({
  blurCamera: async () => {
    await waitForBlur;
    const stream = fakeStream("video", "blur");
    blurs.push(stream);
    return { stream, stop: () => stream.getTracks()[0]!.stop() };
  },
}));
const before = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
beforeEach(() => {
  asks = [];
  cameras = [];
  blurs = [];
  waitForBlur = undefined;
  const devices = ["v1", "v2"].map((deviceId) => ({
    kind: "videoinput",
    deviceId,
    label: deviceId,
    groupId: "g",
  }));
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      enumerateDevices: async () => devices,
      getUserMedia: (wanted: {
        video?: { deviceId?: { ideal: string } };
        audio?: unknown;
      }) => {
        if (!wanted.video) return Promise.resolve(fakeStream("audio", "a1"));
        const id = wanted.video.deviceId?.ideal ?? "v1";
        return new Promise<MediaStream>((resolve, reject) => {
          asks.push({
            id,
            async give() {
              const stream = fakeStream("video", id);
              cameras.push(stream);
              resolve(stream);
              await settle();
              return stream;
            },
            async refuse() {
              reject(new Error("denied"));
              await settle();
            },
          });
        });
      },
    },
  });
});
afterEach(() => {
  if (before) Object.defineProperty(navigator, "mediaDevices", before);
  else Reflect.deleteProperty(navigator, "mediaDevices");
});

function dialog() {
  const open = state(true),
    sent: { stream: MediaStream; stop(): void }[] = [],
    problems: string[] = [];
  let preview!: ReturnType<typeof createCameraPreview>;
  const leave = effectRoot(() => {
    preview = createCameraPreview({
      get open() {
        return get(open) as boolean;
      },
      set open(value) {
        set(open, value);
      },
      confirm: (stream, stop) => void sent.push({ stream, stop }),
      problem: (text) => void problems.push(text),
      t: (text) => text,
    });
  });
  flush();
  return {
    preview,
    sent,
    problems,
    leave,
    isOpen: () => get(open) as boolean,
    show(value: boolean) {
      set(open, value);
      flush();
    },
  };
}

test("one opening asks for one camera, and closing turns it off", async () => {
  const screen = dialog();
  await asks[0]!.give();
  expect(asks).toHaveLength(1);
  expect(screen.preview.camera).toBe("v1");
  expect(live(cameras)).toBe(1);
  screen.show(false);
  expect(live(cameras)).toBe(0);
  screen.show(true);
  await asks[1]!.give();
  expect(asks).toHaveLength(2);
  expect(live(cameras)).toBe(1);
  screen.leave();
});

test("another camera is asked for once, and the one before goes off", async () => {
  const screen = dialog();
  await asks[0]!.give();
  void screen.preview.choose("v2");
  expect(live(cameras)).toBe(0);
  const second = await asks[1]!.give();
  expect(asks.map((ask) => ask.id)).toEqual(["v1", "v2"]);
  expect(screen.preview.shown).toBe(second);
  expect(live(cameras)).toBe(1);
  screen.leave();
});

test("two quick changes keep only the last camera, in any order of the answers", async () => {
  const screen = dialog();
  await asks[0]!.give();
  void screen.preview.choose("v2");
  void screen.preview.choose("v1");
  const last = await asks[2]!.give();
  await asks[1]!.give();
  expect(screen.preview.shown).toBe(last);
  expect(screen.preview.camera).toBe("v1");
  expect(live([last])).toBe(1);
  expect(live(cameras)).toBe(1);
  screen.leave();
});

test("the dialog goes away: its camera goes off", async () => {
  const screen = dialog();
  await asks[0]!.give();
  screen.leave();
  expect(live(cameras)).toBe(0);
});

test("the answer comes after the dialog closed, opened again or went away", async () => {
  const closed = dialog();
  closed.show(false);
  await asks[0]!.give();
  expect(live(cameras)).toBe(0);

  closed.show(true);
  closed.show(false);
  closed.show(true);
  await asks[1]!.give();
  expect(live(cameras)).toBe(0);
  const now = await asks[2]!.give();
  expect(closed.preview.shown).toBe(now);
  expect(live(cameras)).toBe(1);
  closed.leave();

  const gone = dialog();
  gone.leave();
  await asks[3]!.give();
  expect(live(cameras)).toBe(0);
});

test("a refused camera says why once and closes; a refusal after the close says nothing", async () => {
  const screen = dialog();
  await asks[0]!.refuse();
  expect(screen.problems).toEqual(["Sem acesso à câmera."]);
  expect(screen.isOpen()).toBe(false);
  screen.show(true);
  screen.show(false);
  await asks[1]!.refuse();
  expect(screen.problems).toHaveLength(1);
  screen.leave();
});

test("a confirmed camera stays on until the call stops it", async () => {
  const screen = dialog();
  const stream = await asks[0]!.give();
  screen.preview.confirm();
  flush();
  expect(screen.isOpen()).toBe(false);
  expect(screen.sent[0]!.stream).toBe(stream);
  screen.leave();
  expect(live(cameras)).toBe(1);
  screen.sent[0]!.stop();
  expect(live(cameras)).toBe(0);
});

test("the blur goes off with its camera, also when it is ready too late", async () => {
  const screen = dialog();
  await asks[0]!.give();
  let ready!: () => void;
  waitForBlur = new Promise((done) => (ready = done));
  screen.preview.pick("light");
  await settle();
  void screen.preview.choose("v2");
  ready();
  await settle();
  expect(blurs).toHaveLength(1);
  expect(live(blurs)).toBe(0);
  // The new camera gets its own blur, and both go to the call.
  await asks[1]!.give();
  expect(screen.preview.shown).toBe(blurs[1]!);
  screen.preview.confirm();
  flush();
  expect([live(cameras), live(blurs)]).toEqual([1, 1]);
  screen.sent[0]!.stop();
  expect([live(cameras), live(blurs)]).toEqual([0, 0]);
  screen.leave();
  // "Leve" stays for the next dialog of the tab: back to none for the other tests.
  const next = dialog();
  await asks[2]!.give();
  next.preview.pick("none");
  next.preview.confirm();
  flush();
  next.sent[0]!.stop();
  next.leave();
  expect([live(cameras), live(blurs)]).toEqual([0, 0]);
});

// ---- the camera in the call ----

/** A call with a fake connection. `tracks` answers each request to send a track. */
async function inCall(tracks: () => Promise<unknown>) {
  const answer = { type: "answer", sdp: "" };
  class Connection {
    connectionState = "connected";
    localDescription = { sdp: "" };
    closed = false;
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
    async setRemoteDescription() {
      if (this.closed) throw new Error("closed");
    }
    close() {
      this.closed = true;
    }
  }
  const page = globalThis as unknown as Record<string, unknown>;
  const kept = { pc: page.RTCPeerConnection, document: page.document };
  page.RTCPeerConnection = Connection;
  page.document = {
    visibilityState: "visible",
    addEventListener() {},
    removeEventListener() {},
  };
  let first = true;
  const api = {
    join: async () => "s1",
    leave: async () => {},
    close: async () => {},
    usage: async () => {},
    tracks: async () => {
      if (!first) return tracks();
      first = false;
      return { sessionDescription: answer };
    },
  } as unknown as CallApi;
  const call = createCallSession(
    "sala",
    api,
    () => true,
    () => "main",
  );
  let view!: { phase: string; camera: boolean };
  const off = call.state.subscribe((value) => (view = value));
  call.join();
  await settle();
  expect(view.phase).toBe("in");
  return {
    call,
    view: () => view,
    answer,
    end() {
      call.leave();
      off();
      page.RTCPeerConnection = kept.pc;
      page.document = kept.document;
    },
  };
}
const camera = () => {
  const stream = fakeStream("video", "v1");
  let stops = 0;
  return {
    stream,
    stop() {
      stops++;
      stream.getTracks()[0]!.stop();
    },
    stops: () => stops,
  };
};

test("the call keeps the camera on until it is turned off, or the call ends", async () => {
  const room = await inCall(async () => ({
    sessionDescription: { type: "answer", sdp: "" },
  }));
  const one = camera();
  room.call.startCamera(one.stream, one.stop);
  await settle();
  expect(room.view().camera).toBe(true);
  expect(live([one.stream])).toBe(1);
  room.call.stopCamera();
  expect(live([one.stream])).toBe(0);
  await settle();
  const two = camera();
  room.call.startCamera(two.stream, two.stop);
  await settle();
  expect(live([two.stream])).toBe(1);
  room.end();
  expect(live([two.stream])).toBe(0);
  expect([one.stops(), two.stops()]).toEqual([1, 1]);
});

test("a camera that the call does not take goes off", async () => {
  for (const tracks of [
    async () => "limit",
    async () => ({}),
    async () => {
      throw new Error("call tracks 500");
    },
  ]) {
    const room = await inCall(tracks);
    const mine = camera();
    room.call.startCamera(mine.stream, mine.stop);
    await settle();
    expect(room.view().camera).toBe(false);
    expect(live([mine.stream])).toBe(0);
    expect(mine.stops()).toBe(1);
    room.end();
  }
});

test("leaving while the camera is on its way turns it off at once", async () => {
  let give!: (value: unknown) => void;
  const room = await inCall(() => new Promise((done) => (give = done)));
  const mine = camera();
  room.call.startCamera(mine.stream, mine.stop);
  await settle();
  const second = camera();
  room.call.startCamera(second.stream, second.stop);
  expect(live([second.stream])).toBe(0);
  room.call.leave();
  expect(live([mine.stream])).toBe(0);
  give({ sessionDescription: room.answer });
  await settle();
  expect(mine.stops()).toBe(1);
  expect(room.view().camera).toBe(false);
  room.end();
});
