import { coveredTop } from "../../chat-viewport/surface";

/** Hover intent: leaving the stack closes the list only after a short delay, which entering the list (or the stack
 *  again) cancels, so the pointer can travel to it and scroll it. The list's bridge covers the gap. */
const CLOSE_DELAY = 180;
/** One list in the room at a time: hovering another message's faces while one is still closing hands it over at once
 *  instead of showing two. This takes it from the message that has it. */
let handOver: (() => void) | undefined;

/** The top of the scrolling list that holds `node`, or the window's. */
function roomTop(node: HTMLElement) {
  for (let up = node.parentElement; up; up = up.parentElement) {
    const { overflowY } = getComputedStyle(up);
    if (overflowY === "auto" || overflowY === "scroll")
      return up.getBoundingClientRect().top + coveredTop(up);
  }
  return 0;
}

/** When the list of who saw a message shows: on hover, with the focus or by a press, until Esc. */
export function createSeenList() {
  let mine = $state.raw(false),
    opened = $state.raw(false),
    hovered = $state.raw(false),
    focused = $state.raw(false),
    dismissed = $state.raw(false),
    below = $state.raw(false);
  let group: HTMLElement | undefined,
    closing: ReturnType<typeof setTimeout> | undefined;
  const shown = $derived(mine && !dismissed && (opened || hovered || focused));
  const release = () => {
    mine = false;
  };
  const claim = () => {
    if (handOver !== release) handOver?.();
    handOver = release;
    mine = true;
  };
  const stay = () => clearTimeout(closing);
  const dismiss = () => {
    dismissed = true;
    opened = false;
  };
  $effect(() => () => {
    stay();
    if (handOver === release) handOver = undefined;
  });
  return {
    get shown() {
      return shown;
    },
    /** There is no room for it above the faces. */
    get below() {
      return below;
    },
    enter() {
      stay();
      claim();
      hovered = true;
      dismissed = false;
    },
    leave() {
      stay();
      closing = setTimeout(() => {
        hovered = false;
      }, CLOSE_DELAY);
    },
    focus() {
      claim();
      focused = true;
      dismissed = false;
    },
    blur() {
      focused = false;
      opened = false;
    },
    press() {
      claim();
      opened = !opened;
      dismissed = !opened;
    },
    key(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      dismiss();
      event.stopPropagation();
    },
    /** Esc closes it also when only the pointer opened it (the stack has no focus then). */
    windowKey(event: KeyboardEvent) {
      if (event.key !== "Escape" || !shown || focused) return;
      stay();
      dismiss();
    },
    group(node: HTMLElement) {
      group = node;
      return () => {
        group = undefined;
      };
    },
    /** Where it opens: above the faces, 8px off; below them when the room above is too short for it. Measured each
     *  time it opens, before it is seen. */
    place(node: HTMLElement) {
      if (!group) return;
      const room =
        group.getBoundingClientRect().top - Math.max(0, roomTop(group));
      below = room < node.offsetHeight;
      return () => {
        below = false;
      };
    },
  };
}
export type SeenListState = ReturnType<typeof createSeenList>;
