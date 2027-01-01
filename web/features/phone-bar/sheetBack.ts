import { inAppEntry } from "../navigation/back";

/** The entry of an open sheet, in the history. */
const MARK = "vbPhoneSheet";
type Page = Pick<Window, "addEventListener" | "removeEventListener"> & {
  history: Pick<History, "state" | "pushState" | "back">;
  location: Pick<Location, "pathname" | "search" | "hash">;
};
const fields = (state: unknown): Record<string, unknown> =>
  state && typeof state === "object" && !Array.isArray(state)
    ? { ...state }
    : {};

/**
 * The system's Back closes the sheet that grows from the home's bar, before it leaves the home: while it is open it has
 * one history entry at the page's own address. `sync` says if it is open.
 *
 * What the sheet opens (a DM) takes its page over that entry. The entry stays between the two pages, and the way back
 * goes past it, so one Back is the home. That page comes inside its slide, after the sheet closed (`leaves`): a Back for
 * the entry here would take the new page away.
 */
export function createSheetBack(close: () => void, page: Page = window) {
  let open = false;
  const ours = () => fields(page.history.state)[MARK] === true;
  const pop = () => {
    if (!ours()) close();
    else if (!open) page.history.back();
  };
  page.addEventListener("popstate", pop);
  // A page that loads on a sheet's entry: the sheet is gone.
  if (ours()) page.history.back();
  return {
    sync(next: boolean, leaves = false) {
      if (next === open) return;
      open = next;
      if (open && !ours()) {
        const { pathname, search, hash } = page.location;
        page.history.pushState(
          {
            ...fields(page.history.state),
            ...inAppEntry(page.history.state),
            [MARK]: true,
          },
          "",
          pathname + search + hash,
        );
      } else if (!open && !leaves && ours()) page.history.back();
    },
    dispose() {
      page.removeEventListener("popstate", pop);
    },
  };
}
