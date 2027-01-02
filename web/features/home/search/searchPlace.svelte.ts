import { flushSync, tick, untrack } from "svelte";
import type { SearchSession } from "../../app-navigation/search";
import { keepWords, keptScroll, keptWords, pushWords } from "./searchEntry";

/** The list that comes back starts at its top: another one was picked. */
let fromTop = false;
/** The phone's bar opens the search: its field is not on the page before. It has its entry at once, so Back closes it.
 *  The field takes the focus in the tap itself, or an iPhone opens no keyboard. `dialog`: a home with no list yet has no
 *  field. */
export function openHomeSearch(search: SearchSession, dialog: () => void) {
  const field = document.querySelector<HTMLInputElement>(
    "[data-home-search] input",
  );
  if (!field) return dialog();
  flushSync(() => {
    if (keptWords() === null) pushWords("");
    if (!search.state.peek().open) search.open(true);
  });
  field.focus();
}
/** Back to the list: Back pops the search's entry. With none, the search just closes. */
export function leaveHomeSearch(search: SearchSession, top = false) {
  const { inline, open } = search.state.peek();
  if (keptWords() !== null) {
    fromTop = top;
    history.back();
  } else if (open && inline) search.close();
}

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
      const top = fromTop ? 0 : keptScroll();
      fromTop = false;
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
        // The phone's bar opened it with no words yet: its results start at the top too.
        if (!shown && words.trim()) {
          shown = true;
          scrollTo({ top: 0 });
        }
        return;
      }
      if (!words.trim()) return;
      shown = true;
      pushWords(words);
      scrollTo({ top: 0 });
    },
    /** × and Esc: back to the list. */
    leave: () => leaveHomeSearch(props().search),
  };
}
