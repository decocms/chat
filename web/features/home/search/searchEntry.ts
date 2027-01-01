import { inAppEntry } from "../../navigation/back";

// The phone home's search in the browser's history (HomeSearch): one entry holds its words, and the list's entry holds
// where the list was.
const WORDS = "vbHomeSearch",
  SCROLL = "vbHomeScroll";
const fields = (): Record<string, unknown> => {
  const state: unknown = history.state;
  return state && typeof state === "object" && !Array.isArray(state)
    ? { ...state }
    : {};
};
const here = () => location.pathname + location.search + location.hash;
/** The words of this history entry: null on an entry that is not a search. */
export const keptWords = () => {
  const words = fields()[WORDS];
  return typeof words === "string" ? words : null;
};
/** Where the list was when its search began. */
export const keptScroll = () => {
  const top = fields()[SCROLL];
  return typeof top === "number" ? top : null;
};
/** This entry is a search: it gets the new words. */
export const keepWords = (words: string) =>
  history.replaceState({ ...fields(), [WORDS]: words }, "", here());
/** The first letter: a new entry for the search, and where the list was on its own entry for the way back. */
export function pushWords(words: string) {
  history.replaceState({ ...fields(), [SCROLL]: scrollY }, "", here());
  history.pushState(
    { ...inAppEntry(history.state), [WORDS]: words },
    "",
    here(),
  );
}
