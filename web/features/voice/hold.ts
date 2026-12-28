/** Holding this long starts the recording; less is a tap, whose click starts one that goes on by itself. */
export const HOLD_START_MS = 250;
/** Dragged this far: to the side cancels, up locks. */
export const CANCEL_DX = 110;
export const LOCK_DY = 70;
/** The click of the finger that ended a hold comes within this time, and is not a press. */
const AFTER_MS = 400;

/** What a finger that holds the microphone did. A drag counts only in its main direction, and only left or up. */
export function holdDrag(dx: number, dy: number) {
  const x = Math.min(0, dx),
    y = Math.min(0, dy),
    side = Math.abs(x) > Math.abs(y);
  return {
    x: side ? x : 0,
    y: side ? 0 : y,
    end:
      side && x < -CANCEL_DX
        ? ("cancel" as const)
        : !side && y < -LOCK_DY
          ? ("lock" as const)
          : null,
  };
}

/** Hold to record, on a touch screen: let go to send, drag left to cancel, drag up to lock. A mouse only clicks. The
 *  events are followed on the document, so the button can go under the recording bar meanwhile. */
export function holdMicrophone(
  button: HTMLElement,
  on: {
    enabled(): boolean;
    start(): void;
    drag(x: number, y: number): void;
    end(how: "send" | "cancel" | "lock"): void;
  },
) {
  let released = -AFTER_MS,
    stop: (() => void) | undefined;
  const down = (event: PointerEvent) => {
    if (event.pointerType === "mouse" || event.button || !on.enabled()) return;
    event.preventDefault();
    stop?.();
    const { clientX, clientY, pointerId } = event;
    let held = false;
    const timer = setTimeout(() => {
      held = true;
      on.start();
    }, HOLD_START_MS);
    const finish = (how?: "send" | "cancel" | "lock") => {
      stop?.();
      if (!held) return;
      released = performance.now();
      if (how) on.end(how);
    };
    const move = (next: PointerEvent) => {
      if (!held || next.pointerId !== pointerId) return;
      const drag = holdDrag(next.clientX - clientX, next.clientY - clientY);
      if (drag.end) finish(drag.end);
      else on.drag(drag.x, drag.y);
    };
    const up = (next: PointerEvent) => {
      if (next.pointerId === pointerId) finish("send");
    };
    // The system took the finger (a call, a gesture of the phone): the recording goes on, and nothing is sent.
    const lost = (next: PointerEvent) => {
      if (next.pointerId === pointerId) finish("lock");
    };
    document.addEventListener("pointermove", move, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", lost, true);
    stop = () => {
      clearTimeout(timer);
      document.removeEventListener("pointermove", move, true);
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("pointercancel", lost, true);
      stop = undefined;
    };
  };
  const after = () => performance.now() - released < AFTER_MS;
  const click = (event: MouseEvent) => {
    if (!after()) return;
    event.preventDefault();
    event.stopPropagation();
  };
  // A long press opens no menu of the browser over the recording.
  const menu = (event: Event) => event.preventDefault();
  button.addEventListener("pointerdown", down);
  button.addEventListener("contextmenu", menu);
  document.addEventListener("click", click, true);
  return () => {
    stop?.();
    button.removeEventListener("pointerdown", down);
    button.removeEventListener("contextmenu", menu);
    document.removeEventListener("click", click, true);
  };
}
