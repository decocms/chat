/** The longest wait for an idle moment. */
const IDLE_LIMIT_MS = 2000;
/** The wait after the paint where the browser cannot say that it is idle (Safari). */
const NO_IDLE_MS = 200;

/** Runs `work` once, when the next paint is done and the browser is idle. Returns what cancels it. */
export function afterPaint(work: () => void): () => void {
  let cancel = () => cancelAnimationFrame(frame);
  // An idle moment can come before the first paint: the frame goes first.
  const frame = requestAnimationFrame(() => {
    if (typeof requestIdleCallback === "function") {
      const idle = requestIdleCallback(work, { timeout: IDLE_LIMIT_MS });
      cancel = () => cancelIdleCallback(idle);
    } else {
      const timer = setTimeout(work, NO_IDLE_MS);
      cancel = () => clearTimeout(timer);
    }
  });
  return () => cancel();
}
