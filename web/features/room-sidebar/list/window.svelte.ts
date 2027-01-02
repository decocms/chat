import { tick } from "svelte";
import {
  INBOX_ROW_HEIGHT,
  inboxReveal,
  inboxWindow,
  type InboxRow,
} from "../inbox";

// The button, not its wrapper: a wrapper that comes in or goes out animates its height.
const ROW = ":scope > [data-inbox-wrap]:not([data-leaving]) [data-inbox-row]";

/** Calls `onmove` when the node's own scroll, a parent's or its size changes. Another part of the page that scrolls
 *  (the chat) does not move the list. */
function watchPlace(node: HTMLElement, onmove: () => void) {
  const onscroll = ({ target }: Event) => {
    if (
      target === document ||
      (target instanceof Node && target.contains(node))
    )
      onmove();
  };
  window.addEventListener("scroll", onscroll, { capture: true, passive: true });
  window.addEventListener("resize", onmove);
  const observer =
    typeof ResizeObserver === "function" ? new ResizeObserver(onmove) : null;
  observer?.observe(node);
  return () => {
    window.removeEventListener("scroll", onscroll, { capture: true });
    window.removeEventListener("resize", onmove);
    observer?.disconnect();
  };
}

/**
 * The window: only the rows on screen, and INBOX_OVERSCAN more on each side, are drawn; the others are the list's
 * padding (windowStyle). Every thread row has one height (InboxRow's lines are fixed), measured on a drawn row.
 */
export function createListWindow(
  shown: () => readonly InboxRow[],
  /** The thread whose menu is open: its row stays drawn. */
  menuThread: () => string | undefined,
) {
  let scroller = $state.raw<HTMLElement | null>(null),
    list = $state.raw<HTMLElement | null>(null);
  let rowHeight = $state.raw(INBOX_ROW_HEIGHT),
    offset = $state.raw(0),
    viewport = $state.raw(0);
  // The focused row stays drawn when it scrolls a little out of the window (its focus is not lost).
  let focusId = $state.raw<string | null>(null);
  const indexOf = (id: string) =>
    shown().findIndex((row) => row.epic.id === id);
  function measure() {
    if (!scroller || !list) return;
    const box = scroller.getBoundingClientRect(),
      top = Math.max(box.top, 0),
      bottom = Math.min(box.bottom, window.innerHeight);
    const height = list.querySelector(ROW)?.getBoundingClientRect().height ?? 0;
    if (height > 0 && Math.abs(height - rowHeight) > 0.01) rowHeight = height;
    // The visible part of the list, also when a parent scrolls instead (a DM's threads).
    offset = top - list.getBoundingClientRect().top;
    viewport = bottom - top;
  }
  let frame = 0;
  function schedule() {
    if (frame || typeof requestAnimationFrame !== "function") return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      measure();
    });
  }
  $effect(() => {
    if (!scroller) return;
    const stop = watchPlace(scroller, schedule);
    return () => {
      stop();
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    };
  });
  // Measure again when the rows change (the first draw, a chip, the search closed).
  const count = () => shown().length;
  $effect(() => {
    void count();
    void list;
    schedule();
  });
  function rangeNow() {
    const keep = [focusId, menuThread()].flatMap((id) =>
      id ? [indexOf(id)] : [],
    );
    return inboxWindow({ count: count(), rowHeight, offset, viewport, keep });
  }
  const range = $derived.by(rangeNow);
  const isOnScreen = () => viewport > 0;
  const onScreen = $derived.by(isOnScreen);
  return {
    get range() {
      return range;
    },
    /** A part of the list is on the screen. */
    get onScreen() {
      return onScreen;
    },
    /** The rows' wrappers, as drawn now. */
    wraps: () =>
      list?.querySelectorAll<HTMLElement>(":scope > [data-inbox-wrap]") ?? [],
    scrolls(node: HTMLElement) {
      scroller = node;
      return () => {
        scroller = null;
      };
    },
    lists(node: HTMLElement) {
      list = node;
      // The next list can be here already (the search closed).
      return () => {
        if (list === node) list = null;
      };
    },
    focus(event: FocusEvent) {
      const wrap = (event.target as HTMLElement).closest("[data-inbox-wrap]");
      focusId = wrap?.getAttribute("data-inbox-wrap") ?? null;
    },
    blur(event: FocusEvent) {
      if (!list?.contains(event.relatedTarget as Node | null)) focusId = null;
    },
    /** After the draw, scrolls so that the thread's row shows. A thread that is not in the list does nothing. */
    async reveal(id: string) {
      await tick();
      measure();
      if (!scroller || !list) return;
      // The scroller's own box, not the part on screen: a drawer that still slides in shows only a part of it.
      const by = inboxReveal({
        index: indexOf(id),
        rowHeight,
        offset:
          scroller.getBoundingClientRect().top -
          list.getBoundingClientRect().top,
        viewport: scroller.clientHeight,
      });
      if (by) scroller.scrollTop += by;
    },
  };
}
