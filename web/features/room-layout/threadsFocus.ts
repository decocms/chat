import { tick } from "svelte";
import { visible } from "../../lib/visible";

/** The threads box has two ◫: in its own top row (open) and in the top bar (closed). Each one goes away when it is
 *  used, so the keyboard's focus goes to the other one, not to the page's start (review of decocms/chat#1784). */
const CONTROLS = "[data-threads-close], [data-threads-toggle]";
/** What goes away: the room's box, the shell's list (the Inbox) and the top bar's ◫. */
const LEAVES = "[data-room-sidebar], [data-home-dms], [data-threads-toggle]";

const shown = (element: Element) =>
  element.isConnected && visible(element) && !element.closest("[inert]");

let moving = false;
/** The focus on the top bar's ◫ was moved there, not brought by the person: it does not peek the box. */
export const threadsFocusMoving = () => moving;

export function focusThreadsControl(control: HTMLElement | null | undefined) {
  moving = true;
  try {
    control?.focus({ preventScroll: true });
  } finally {
    moving = false;
  }
}

/** Closes or opens the threads box. A focus that would go away with it moves to the other ◫; any other focus (the
 *  composer, with ⌘\) stays where it is. */
export function toggleThreadsKeepingFocus(toggle: () => void) {
  const from = document.activeElement;
  const leaves = !!from?.closest(LEAVES);
  toggle();
  if (!from || !leaves) return;
  void tick().then(() => {
    const now = document.activeElement;
    if (shown(from) || (now && now !== from && now !== document.body)) return;
    focusThreadsControl(
      [...document.querySelectorAll<HTMLElement>(CONTROLS)].find(shown),
    );
  });
}
