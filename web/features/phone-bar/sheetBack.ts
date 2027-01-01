import { inAppEntry } from "../navigation/back";

/** The entry of an open sheet, in the history. */
const MARK = "vbPhoneSheet";
type Page = {
  history: Pick<History, "state" | "pushState" | "replaceState" | "back">;
  location: Pick<Location, "pathname" | "search" | "hash">;
};
const fields = (state: unknown): Record<string, unknown> =>
  state && typeof state === "object" && !Array.isArray(state)
    ? { ...state }
    : {};

/** How long a page waits for the Back of the sheet's entry before it goes on without it. A Back that comes after it
 *  takes the page away, so it is far longer than a slow phone's. With no page that waits there is no limit. */
const POP_MS = 3000;

/** The home's sheet. There is one home. */
let sheet: { pop(): boolean; defer(run: () => void): boolean } | null = null;

/** A Back or Forward of the sheet's entry: the page under it did not change, so the app does nothing with it. */
export const sheetPop = () => sheet?.pop() ?? false;
/** True: `run`, which goes to another page, comes once the sheet's entry is gone. */
export const deferPastSheet = (run: () => void) => sheet?.defer(run) ?? false;

/**
 * The system's Back closes the sheet that grows from the home's bar, before it leaves the home: while it is open it has
 * one history entry at the page's own address. `sync` says if it is open.
 *
 * The entry goes with the sheet, and its own Back is not a page change for the app (`sheetPop`): a dialog that the
 * sheet opened stays. A page that the sheet opens waits for that Back (`deferPastSheet`), which would take it away. So
 * the page comes over the home itself, and no entry of a closed sheet stays between the two.
 */
export function createSheetBack(close: () => void, page: Page = window) {
  let open = false,
    /** Our own Back is on its way. */
    going = false,
    /** The sheet's address: the home's. */
    at = "",
    timer: ReturnType<typeof setTimeout> | undefined,
    gone = false,
    next: (() => void) | undefined;
  const ours = () => fields(page.history.state)[MARK] === true;
  const here = () =>
    page.location.pathname + page.location.search + page.location.hash;
  const leave = () => {
    if (going || !ours()) return;
    going = true;
    at = here();
    page.history.back();
  };
  /** Our Back came, or it will not: what waits for it, for the one call. */
  const settle = () => {
    clearTimeout(timer);
    timer = undefined;
    going = false;
    const run = next;
    next = undefined;
    if (gone && sheet === mine) sheet = null;
    return run;
  };
  /** No Back came: the entry becomes a plain one of the page, and nothing waits any more. */
  const lost = () => {
    if (ours()) {
      const state = fields(page.history.state);
      delete state[MARK];
      page.history.replaceState(state, "", here());
    }
    const run = settle();
    if (open && !gone) close();
    run?.();
  };
  const mine = {
    pop() {
      // Forward, to the entry of a sheet that closed.
      if (ours()) {
        if (!open) leave();
        return true;
      }
      if (!going && !open) return false;
      const run = settle();
      if (open && !gone) close();
      run?.();
      // A jump over more than the sheet's entry is a page change too.
      return !!run || here() === at;
    },
    defer(run: () => void) {
      if (!going && !ours()) return false;
      next = run;
      leave();
      timer ??= setTimeout(lost, POP_MS);
      return true;
    },
  };
  sheet = mine;
  // A page that loads on a sheet's entry: the sheet is gone.
  leave();
  return {
    sync(now: boolean) {
      if (now === open) return;
      open = now;
      if (!open) leave();
      else if (!ours()) {
        at = here();
        page.history.pushState(
          {
            ...fields(page.history.state),
            ...inAppEntry(page.history.state),
            [MARK]: true,
          },
          "",
          at,
        );
      }
    },
    dispose() {
      gone = true;
      // A page that waits still comes: here it would meet our Back, which takes it away.
      if (!going && sheet === mine) sheet = null;
    },
  };
}
