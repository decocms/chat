import { VOICE_MAX_MS } from "../../../shared/composition";
import type { FireCapture, FireCaptureFactory } from "../composer/fireAudio";
import type { ClientClock } from "../../lib/client/clock";
import { createLiveWave } from "./liveWave";
import { LEVEL_MS } from "./wave";
import { finishedAudio } from "./webmDuration";

/** Shorter than this, there is nothing to hear: a tap by mistake. */
export const VOICE_MIN_MS = 1000;
/** A recording that is ready to send, or that waits in its thread's composer after you left it. */
export type VoiceRecording = Readonly<{
  blob: Blob;
  ms: number;
  /** One level (0 to 1) each LEVEL_MS. */
  levels: readonly number[];
}>;
export type VoiceIssue = "denied" | "no-mic" | "failed" | "short" | "limit";
export type VoiceView = Readonly<{
  /** opening: it waits for the microphone, which can ask for the permission. */
  phase: "idle" | "opening" | "recording" | "paused";
  /** The finger holds the microphone: letting go sends. */
  held: boolean;
  /** Paused, and it can go on. Not after the limit, a lost microphone, or a return to the thread. */
  resumable: boolean;
  /** Changes at each pause: the sound to listen to is another one. */
  take: number;
}>;
const IDLE: VoiceView = {
  phase: "idle",
  held: false,
  resumable: false,
  take: 0,
};
const nameOf = (error: unknown) =>
  typeof error === "object" && error && "name" in error
    ? String(error.name)
    : "";

/** The composer's voice message: one recording at a time, from the microphone to a file. It never sends by itself and
 *  never drops a recording by itself: what ends it early (the limit, a lost microphone) leaves it paused. */
export function createVoiceRecorder(options: {
  capture: FireCaptureFactory;
  clock: ClientClock;
  now(): number;
  view(value: VoiceView): void;
  issue(value: VoiceIssue): void;
}) {
  let view = IDLE,
    ticket = 0,
    take = 0,
    capture: FireCapture | null = null,
    chunks: Blob[] = [],
    /** The sound to listen to while it is paused: the chunks as one whole file. */
    heard: Blob | undefined,
    type = "",
    wave = createLiveWave(),
    /** Stops the meter. It runs only while it records. */
    deaf: (() => void) | undefined,
    before = 0,
    since: number | null = null,
    limit: unknown,
    /** The file is closed: the microphone is off and nothing more comes. */
    closed = false,
    onclosed: (() => void) | undefined,
    active = true;
  function show(next: Partial<VoiceView>) {
    view = { ...view, ...next };
    if (active) options.view(view);
  }
  const ms = () =>
    Math.min(
      VOICE_MAX_MS,
      before + (since === null ? 0 : options.now() - since),
    );
  function hold() {
    before = ms();
    since = null;
    deaf?.();
    deaf = undefined;
    if (limit !== undefined) options.clock.cancel(limit);
    limit = undefined;
  }
  const sound = () => new Blob(chunks, { type });
  async function prepare() {
    const mine = ticket,
      piece = take,
      whole = await finishedAudio(sound(), before);
    if (mine === ticket && piece === take) heard = whole;
  }
  function run() {
    heard = undefined;
    since = options.now();
    limit = options.clock.schedule(() => {
      limit = undefined;
      if (view.phase !== "recording") return;
      hold();
      options.issue("limit");
      capture?.stop();
    }, VOICE_MAX_MS - before);
  }
  function listen() {
    try {
      deaf = capture?.observeLevel?.((rms) => {
        // The bar on screen reads each frame (`hear`); this one is for when nothing draws, or draws slowly.
        if (
          since !== null &&
          (!wave.levels.length || ms() - wave.at() > LEVEL_MS / 2)
        )
          wave.hear(rms, ms());
      });
    } catch {
      // No meter in this browser: a flat line, and the sound is recorded all the same.
    }
  }
  function release() {
    const old = capture;
    capture = null;
    options.capture.release?.();
    old?.dispose();
  }
  function reset() {
    ticket++;
    hold();
    release();
    chunks = [];
    heard = undefined;
    wave = createLiveWave();
    before = 0;
    closed = false;
    onclosed = undefined;
    show(IDLE);
  }
  /** The recorder ended: asked (finish, the limit) or not (the microphone went away). */
  function ended() {
    hold();
    closed = true;
    release();
    const waiting = onclosed;
    onclosed = undefined;
    if (waiting) waiting();
    else {
      show({ phase: "paused", held: false, resumable: false, take: ++take });
      void prepare();
    }
  }
  return {
    view: () => view,
    ms,
    levels: (): readonly number[] => wave.levels,
    wave: () => wave,
    /** Reads the microphone now, for the frame that is about to be drawn. */
    hear() {
      if (since === null) return;
      const at = ms(),
        rms = capture?.level?.(at - wave.at());
      if (rms !== undefined) wave.hear(rms, at);
    },
    async start(held = false) {
      if (!active || view.phase !== "idle") return;
      const mine = ++ticket;
      show({ phase: "opening", held });
      let opened: FireCapture;
      try {
        opened = await options.capture();
      } catch (error) {
        if (mine !== ticket) return;
        reset();
        const name = nameOf(error);
        options.issue(
          name === "NotAllowedError" || name === "SecurityError"
            ? "denied"
            : name === "NotFoundError" || name === "OverconstrainedError"
              ? "no-mic"
              : "failed",
        );
        return;
      }
      if (mine !== ticket) {
        opened.dispose();
        return;
      }
      capture = opened;
      try {
        opened.start(
          (chunk) => {
            if (mine === ticket) chunks.push(chunk);
          },
          () => {
            if (mine === ticket) ended();
          },
          () => {
            // The sound up to here stays; with none, there is nothing to keep.
            if (mine !== ticket) return;
            if (chunks.length) return ended();
            reset();
            options.issue("failed");
          },
        );
        type = opened.type;
      } catch {
        reset();
        options.issue("failed");
        return;
      }
      run();
      show({ phase: "recording" });
      listen();
    },
    /** The finger let go of the lock: it goes on by itself. */
    lock() {
      if (view.phase === "recording" || view.phase === "opening")
        show({ held: false });
    },
    async pause() {
      if (view.phase !== "recording" || !capture) return;
      const mine = ticket;
      hold();
      show({ phase: "paused", held: false, resumable: true, take: ++take });
      await capture.pause?.();
      if (mine === ticket && since === null) await prepare();
    },
    resume() {
      if (view.phase !== "paused" || !view.resumable || !capture) return;
      capture.resume?.();
      run();
      show({ phase: "recording" });
      listen();
    },
    /** What is recorded so far, to listen to while it is paused. */
    preview: () => heard ?? (chunks.length ? sound() : undefined),
    /** Ends the recording and gives it, and the composer is free again. Null when there is nothing to keep. */
    async finish(): Promise<VoiceRecording | null> {
      if (view.phase !== "recording" && view.phase !== "paused") {
        reset();
        return null;
      }
      hold();
      if (!closed && capture) {
        const stopping = capture;
        await new Promise<void>((resolve) => {
          // A recorder that does not answer: send what it gave until now.
          const timer = options.clock.schedule(resolve, 3000);
          onclosed = () => {
            options.clock.cancel(timer);
            resolve();
          };
          stopping.stop();
        });
      }
      const blob = sound(),
        result = { ms: before, levels: wave.levels };
      reset();
      return blob.size
        ? { ...result, blob: await finishedAudio(blob, result.ms) }
        : null;
    },
    /** Puts back a recording that you left in this thread. */
    restore(saved: VoiceRecording) {
      if (view.phase !== "idle") return;
      chunks = [saved.blob];
      type = saved.blob.type;
      wave = createLiveWave(saved.levels);
      before = saved.ms;
      closed = true;
      heard = saved.blob;
      show({ phase: "paused", held: false, resumable: false, take: ++take });
    },
    cancel: reset,
    /** The composer goes: nothing more is shown. `finish` still answers. */
    detach() {
      active = false;
    },
  };
}
export type VoiceRecorder = ReturnType<typeof createVoiceRecorder>;
