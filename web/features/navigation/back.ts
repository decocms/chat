/** The mark on each history entry that the app's router pushed (Gimenes, thread df22340d). The entry before a marked
 *  entry is a page of this app, so the top bar's back can pop it and the page comes back as it was (the list and
 *  its scroll). A deep link, a new tab or a link from another site has no mark: back then goes to the parent route.
 *  A room sheet's entry copies the fields of the entry under it, so the mark stays. */
const MARK = "vbInApp";
/** The entry's place in the app's history: Back has a lower one, Forward a higher one (navigation/motion.ts). */
const PLACE = "vbAt";
/** The address of the entry under this one (path, query and hash), for the phone bar's back label. */
const FROM = "vbFrom";

const fields = (state: unknown): Record<string, unknown> =>
  state && typeof state === "object" && !Array.isArray(state)
    ? { ...state }
    : {};

/** The entry's place; 0 for the page the app started on. */
export const entryPlace = (state: unknown): number => {
  const at = fields(state)[PLACE];
  return typeof at === "number" ? at : 0;
};

/** The state of a new entry that the app pushes over the one with `state`, which is at `from`. */
export const inAppEntry = (
  state: unknown,
  from?: string,
): Record<string, unknown> => ({
  [MARK]: true,
  [PLACE]: entryPlace(state) + 1,
  ...(from ? { [FROM]: from } : {}),
});

/** The state for replaceState on the current entry: the mark (and where it came from) stays if it was there. */
export function keepInApp(state: unknown): Record<string, unknown> | null {
  const kept = fields(state);
  return kept[MARK] === true
    ? {
        [MARK]: true,
        [PLACE]: entryPlace(state),
        ...(typeof kept[FROM] === "string" ? { [FROM]: kept[FROM] } : {}),
      }
    : null;
}

/** The address of the page that back pops to, when it is a page of this app; else null. */
export function entryFrom(state: unknown): string | null {
  const kept = fields(state);
  return kept[MARK] === true && typeof kept[FROM] === "string"
    ? kept[FROM]
    : null;
}

/** True when the entry before this one is a page of this app. */
export const canGoBack = (state: unknown) => fields(state)[MARK] === true;

/** The top bar's back: pop the history when the page before is in the app, else go to `fallback` (the parent
 *  route: the room's threads list, the Home). */
export function goBack(
  history: Pick<History, "back" | "state">,
  fallback: () => void,
) {
  if (canGoBack(history.state)) history.back();
  else fallback();
}
