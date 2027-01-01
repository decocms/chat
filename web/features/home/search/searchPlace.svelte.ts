import { tick, untrack } from "svelte";
import type { SearchSession } from "../../app-navigation/search";
import { keepWords, keptScroll, keptWords, pushWords } from "./searchEntry";

/**
 * The phone home's search and the browser's history. The first letter pushes one history entry that holds the words, so
 * Back leaves the search, not the app, and Back from a result's room comes back to its results. Back, Esc and × go to
 * the list as it was, at the same scroll. `now` is the search session's state.
 */
export function createHomeSearch(
  props: () => { search: SearchSession; away?: boolean },
  now: () => { open: boolean; inline: boolean; query: string },
) {
  const searching = $derived(now().open && now().inline);
  /** The entry's words on screen: the search in place with them, or the list. */
  let shown = false;
  async function sync(returned = false) {
    const { search, away } = props();
    if (away) return;
    const words = keptWords();
    if (words === null) {
      if (searching) search.close();
      if (!shown) return;
      shown = false;
      const top = keptScroll();
      await tick();
      if (top !== null) scrollTo({ top });
      return;
    }
    shown = true;
    if (returned && !searching && search.reopen(words)) return;
    if (!searching) search.open(true);
    if (now().query !== words) search.edit(words);
  }
  // The kept home is on screen again: the route change closed its search, so the entry's results come back here.
  let left = false;
  const comeBack = () => void sync(true);
  $effect(() => {
    if (props().away) left = true;
    else if (left) {
      left = false;
      untrack(comeBack);
    }
  });
  const follow = () => {
    // Back from a result's room lands on the search's entry: its results come back.
    void sync();
    const pop = () => void sync();
    addEventListener("popstate", pop);
    return () => {
      removeEventListener("popstate", pop);
      // The list again when the home leaves: Cmd+K opens empty, as before.
      if (searching) props().search.close();
    };
  };
  $effect(() => untrack(follow));
  return {
    get searching() {
      return searching;
    },
    /** The words in the field. */
    get words() {
      return searching ? now().query : "";
    },
    edit(words: string) {
      const { search } = props();
      if (!searching) search.open(true);
      search.edit(words);
      if (keptWords() !== null) {
        keepWords(words);
        return;
      }
      if (!words.trim()) return;
      shown = true;
      pushWords(words);
      scrollTo({ top: 0 });
    },
    /** × and Esc: back to the list (Back pops the search's entry; with none, the search just closes). */
    leave() {
      if (keptWords() !== null) history.back();
      else if (searching) props().search.close();
    },
  };
}
