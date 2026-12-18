/** The mark on each history entry that the app's router pushed (Gimenes, thread df22340d). The entry before a marked
 *  entry is a page of this app, so the top bar's back can pop it and the page comes back as it was (the list and
 *  its scroll). A deep link, a new tab or a link from another site has no mark: back then goes to the parent route.
 *  A room sheet's entry copies the fields of the entry under it, so the mark stays. `vbFrom` is the path and query of
 *  the page before, for a back that is a link to one page (backLink). */
const MARK = "vbInApp";
const FROM = "vbFrom";

const fields = (state: unknown): Record<string, unknown> =>
  state && typeof state === "object" && !Array.isArray(state)
    ? { ...state }
    : {};

/** The state of a new entry that the app pushes; `from` is the path and query of the page it leaves. */
export const inAppEntry = (from?: string): Record<string, unknown> =>
  from === undefined ? { [MARK]: true } : { [MARK]: true, [FROM]: from };

/** The state for replaceState on the current entry: the mark, and where it came from, stay if they were there. */
export function keepInApp(state: unknown): Record<string, unknown> | null {
  const current = fields(state);
  if (current[MARK] !== true) return null;
  return typeof current[FROM] === "string"
    ? { [MARK]: true, [FROM]: current[FROM] }
    : { [MARK]: true };
}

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
 *  history when the page before is the link's own page (the room's main chat, with its scroll); else, and for
 *  ⌘-click and the like, the link does its own job. A page before in another room is not popped: the crumb names
 *  this room, and on a computer it is the only way to its main chat (the rail reopens the thread you left). */
export function backLink(
  event: MouseEvent & { currentTarget: EventTarget | null },
  history: Pick<History, "back" | "state"> = window.history,
) {
  const link = event.currentTarget;
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    !canGoBack(history.state) ||
    !(link instanceof HTMLAnchorElement) ||
    fields(history.state)[FROM] !== link.pathname + link.search
  )
    return;
  event.preventDefault();
  history.back();
}
