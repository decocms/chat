/**
 * Typing smoothness for browser RUM, without the DOM (browser.ts wires it to the composer's `input` events). Never
 * reads the text.
 * - Latency: each keystroke's input event → the next frame on screen. The keystrokes before one frame share one
 *   callback (a slow stretch keeps all its samples). It starts at `input`, so ChatField's own keydown handlers before
 *   it are not in it, and keys that type nothing (Enter to send, arrows) are not measured.
 * - Frames: while the person types (until BURST_MS after the last keystroke) a requestAnimationFrame loop measures
 *   each frame, the first one from the keystroke. The report weighs them by time (the share of typing time in
 *   frames over JANK_MS), so the refresh rate does not change it.
 * - A hide drops what is being measured (its time is not the app's).
 */
export const BURST_MS = 200;
const MAX_WAITING = 50;
export type TypingEnvironment = {
  /** performance.now() */
  now(): number;
  /** requestAnimationFrame: `fn` gets the frame's time. */
  frame(fn: (at: number) => void): void;
  /** Runs `fn` after the next frame is on screen. */
  afterPaint(fn: () => void): void;
  visible(): boolean;
  keystroke(ms: number): void;
  frameTook(ms: number): void;
};
export function createTypingMeter(env: TypingEnvironment) {
  let waiting: number[] = [],
    looping = false,
    until = 0,
    last: number | undefined,
    /** Bumped by a hide: callbacks from before it measure nothing. */
    era = 0;
  /** A frame loop of this era: a hide ends it (a stale callback stops without counting). */
  function loop(mine: number) {
    const tick = (at: number) => {
      if (mine !== era) return;
      if (!env.visible() || env.now() > until) {
        looping = false;
        last = undefined;
        return;
      }
      if (last !== undefined && at > last) env.frameTook(at - last);
      last = at;
      env.frame(tick);
    };
    env.frame(tick);
  }
  return {
    /** A keystroke in the composer: its input event's timeStamp. */
    input(at: number) {
      if (!env.visible()) return;
      until = env.now() + BURST_MS;
      if (waiting.length < MAX_WAITING) waiting.push(at);
      if (waiting.length === 1) {
        const mine = era;
        env.afterPaint(() => {
          const xs = waiting;
          waiting = [];
          if (mine !== era || !env.visible()) return;
          const now = env.now();
          for (const t of xs) env.keystroke(now - t);
        });
      }
      if (!looping) {
        looping = true;
        last = at;
        loop(era);
      }
    },
    /** The page is hidden. */
    hidden() {
      era++;
      waiting = [];
      looping = false;
      last = undefined;
    },
  };
}
