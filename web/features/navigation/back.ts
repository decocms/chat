/** The mark on each history entry that the app's router pushed (Gimenes, thread df22340d). The entry before a marked
 *  entry is a page of this app, so the top bar's back can pop it and the page comes back as it was (the list and
 *  its scroll). A deep link, a new tab or a link from another site has no mark: back then goes to the parent route.
 *  A room sheet's entry copies the fields of the entry under it, so the mark stays. */
const MARK = "vbInApp";

const fields = (state: unknown): Record<string, unknown> =>
  state && typeof state === "object" && !Array.isArray(state)
    ? { ...state }
    : {};

/** The state of a new entry that the app pushes. */
export const inAppEntry = (): Record<string, unknown> => ({ [MARK]: true });

/** The state for replaceState on the current entry: the mark stays if it was there. */
export const keepInApp = (state: unknown): Record<string, unknown> | null =>
  fields(state)[MARK] === true ? { [MARK]: true } : null;

/** True when the entry before this one is a page of this app. */
export const canGoBack = (state: unknown) => fields(state)[MARK] === true;

/** The top bar's back: pop the history when the page before is in the app, else go to `fallback` (the parent
 *  route: the room's main chat, the Home). */
export function goBack(
  history: Pick<History, "back" | "state">,
  fallback: () => void,
) {
  if (canGoBack(history.state)) history.back();
  else fallback();
}

/** A back that is a link (the desktop top bar's room crumb, whose href is the parent route): a plain click pops the
 *  history when the page before is in the app; else, and for ⌘-click and the like, the link does its own job. */
export function backLink(
  event: MouseEvent,
  history: Pick<History, "back" | "state"> = window.history,
) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    !canGoBack(history.state)
  )
    return;
  event.preventDefault();
  history.back();
}
