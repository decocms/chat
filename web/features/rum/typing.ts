/**
 * Typing smoothness for browser RUM, without the DOM (browser.ts wires it to the composer's `input` events). Never
 * reads the text.
 * - Latency: a keystroke's input event → the next frame on screen. One at a time: a keystroke while one is measured
 *   is not measured (the cost stays one callback per frame).
 * - Frames: while the person types (until BURST_MS after the last keystroke) a requestAnimationFrame loop measures
 *   each frame; over JANK_MS (shared/rum.ts) is a janky frame. The loop stops when the typing stops or the page hides.
 */
export const BURST_MS = 500;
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
  let measuring = false,
    looping = false,
    until = 0,
    last: number | undefined;
  function tick(at: number) {
    if (!env.visible() || env.now() > until) {
      looping = false;
      last = undefined;
      return;
    }
    if (last !== undefined) env.frameTook(at - last);
    last = at;
    env.frame(tick);
  }
  return {
    /** A keystroke in the composer: its input event's timeStamp. */
    input(at: number) {
      if (!env.visible()) return;
      until = env.now() + BURST_MS;
      if (!measuring) {
        measuring = true;
        env.afterPaint(() => {
          measuring = false;
          env.keystroke(env.now() - at);
        });
      }
      if (!looping) {
        looping = true;
        last = undefined;
        env.frame(tick);
      }
    },
  };
}
