// The code of a view that the person has not opened yet, loaded before they do: when the browser is idle, and at once
// when a press or the pointer says that the view comes next.

/** Loads that nobody waits for. */
let running = 0;
/** One of them runs: a file that is gone after a deploy must not reload the page for it (application/mount.ts). The view
 *  asks for the file again when it opens, and reloads then. */
export const loadsEarly = () => running > 0;

/** An idle moment comes by then, also on a busy page. */
const IDLE_LIMIT_MS = 2000;
/** Safari has no idle callback: after the first frames. */
const NO_IDLE_MS = 200;

type EarlyWindow = Pick<
  Window,
  "requestAnimationFrame" | "setTimeout" | "document"
> & { requestIdleCallback?: Window["requestIdleCallback"] };

/** Runs `load` one time: in the first idle moment after a frame, at any press, or when the mouse is on what `leads`
 *  there. After a failure, the next press or move tries again. Returns what ends the waiting. */
export function loadEarly(
  load: () => Promise<unknown>,
  leads: (target: Element) => boolean,
  view: EarlyWindow = window,
) {
  const { document } = view;
  let active = true,
    asked = false;
  const start = () => {
    if (!active || asked) return;
    asked = true;
    running++;
    void load()
      .then(stop, () => void (asked = false))
      .finally(() => running--);
  };
  const over = ({ target }: Event) => {
    if (!asked && target instanceof Element && leads(target)) start();
  };
  const options = { capture: true, passive: true } as const;
  document.addEventListener("pointerdown", start, options);
  document.addEventListener("pointerover", over, options);
  view.requestAnimationFrame(() => {
    if (!active) return;
    if (view.requestIdleCallback)
      view.requestIdleCallback(start, { timeout: IDLE_LIMIT_MS });
    else view.setTimeout(start, NO_IDLE_MS);
  });
  function stop() {
    active = false;
    document.removeEventListener("pointerdown", start, options);
    document.removeEventListener("pointerover", over, options);
  }
  return stop;
}
