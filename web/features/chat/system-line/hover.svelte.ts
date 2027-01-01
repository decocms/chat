const OPEN_DELAY = 150,
  CLOSE_DELAY = 180;

/** The popover of a line: a hover (with intent, so the pointer can travel into it), a tap or a click (which pins it),
 *  Enter. */
export function createHoverPopover() {
  let open = $state.raw(false),
    pinned = false,
    keyboard = false,
    opening: ReturnType<typeof setTimeout> | undefined,
    closing: ReturnType<typeof setTimeout> | undefined;
  const stay = () => {
    clearTimeout(closing);
    closing = undefined;
  };
  const show = () => {
    keyboard = false;
    open = true;
  };
  const hide = () => {
    open = false;
  };
  return {
    get open() {
      return open;
    },
    /** It was opened with the keyboard: the focus goes into it, and back to its button. */
    byKeyboard: () => keyboard,
    /** The popover says that it opened or closed (Esc, a press outside). */
    set(value: boolean) {
      open = value;
      if (!value) pinned = false;
    },
    enter(event: PointerEvent) {
      if (event.pointerType !== "mouse") return;
      stay();
      if (open) return;
      clearTimeout(opening);
      opening = setTimeout(show, OPEN_DELAY);
    },
    leave(event: PointerEvent) {
      if (event.pointerType !== "mouse") return;
      clearTimeout(opening);
      if (pinned || !open) return;
      stay();
      closing = setTimeout(hide, CLOSE_DELAY);
    },
    /** The mouse is in the popover: it stays. */
    inside(event: PointerEvent) {
      if (event.pointerType === "mouse") stay();
    },
    toggle(event: MouseEvent) {
      clearTimeout(opening);
      stay();
      // A click (or Enter: no pointer, detail 0) pins an open popover, or closes a pinned one.
      keyboard = event.detail === 0;
      const close = open && pinned;
      open = !close;
      pinned = !close;
    },
    stop() {
      clearTimeout(opening);
      stay();
    },
  };
}
export type HoverPopover = ReturnType<typeof createHoverPopover>;
