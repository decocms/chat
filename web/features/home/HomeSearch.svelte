<script lang="ts">
  import { onMount, tick, untrack } from "svelte";
  import { readable } from "svelte/store";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import { cn } from "../../lib/studio/utils";
  import type { SearchSession } from "../app-navigation/search";
  import { inAppEntry } from "../navigation/back";
  import { homeText, type HomeLanguage } from "./copy";
  import { HOME_SEARCH } from "./shape";
  /**
   * The phone home's search field, in place (Gimenes, deco.chat msg 4159): no dialog. It drives the same session as
   * Cmd+K (search.ts, opened `inline`), and the home draws its results where its list was (HomeSearchResults).
   * The first letter pushes one history entry that holds the words, so Back leaves the search, not the app, and Back
   * from a result's room comes back to its results. Back, Esc and × go to the list as it was, at the same scroll.
   * A room's threads list on a phone draws this same field over its own search (`room`, Gimenes, df22340d msg 5184):
   * the words filter the room's threads (InboxList), with the room's labels, and no history entry of its own.
   */
  let {
    search,
    lang = "pt",
    away = false,
    placeholder,
    room,
  }: {
    search?: SearchSession;
    lang?: HomeLanguage;
    /** The home stays built under the page it opened (HomePanel `away`): the search waits until it is back. */
    away?: boolean;
    placeholder?: string;
    /** The room's search (InboxList): its words, what an edit does, and its labels. */
    room?: {
      value: string;
      onedit: (words: string) => void;
      label: string;
      placeholder: string;
      clear: string;
    };
  } = $props();
  const IDLE = readable({
    open: false,
    inline: false,
    query: "",
    loading: false,
  });
  const view = $derived(search?.state ?? IDLE);
  const text = (key: Parameters<typeof homeText>[1]) => homeText(lang, key);
  const WORDS = "vbHomeSearch",
    SCROLL = "vbHomeScroll";
  const fields = (): Record<string, unknown> => {
    const state: unknown = history.state;
    return state && typeof state === "object" && !Array.isArray(state)
      ? { ...state }
      : {};
  };
  /** The words of this history entry: null on an entry that is not a search. */
  const kept = () => {
    const words = fields()[WORDS];
    return typeof words === "string" ? words : null;
  };
  let input = $state<HTMLInputElement | null>(null);
  const searching = $derived(!room && $view.open && $view.inline);
  const words = $derived(room ? room.value : searching ? $view.query : "");
  /** The entry's words on screen: the search in place with them, or the list. */
  let shown = false;
  async function sync(returned = false) {
    if (!search || away) return;
    const words = kept();
    if (words === null) {
      if (searching) search?.close();
      if (!shown) return;
      shown = false;
      const top = fields()[SCROLL];
      await tick();
      if (typeof top === "number") scrollTo({ top });
      return;
    }
    shown = true;
    if (returned && !searching && search.reopen(words)) return;
    if (!searching) search?.open(true);
    if ($view.query !== words) search?.edit(words);
  }
  // The kept home is on screen again: the route change closed its search, so the entry's results come back here.
  let left = false;
  $effect(() => {
    if (away) left = true;
    else if (left) {
      left = false;
      untrack(() => void sync(true));
    }
  });
  onMount(() => {
    if (!search) return;
    // Back from a result's room lands on the search's entry: its results come back.
    void sync();
    const pop = () => void sync();
    addEventListener("popstate", pop);
    return () => {
      removeEventListener("popstate", pop);
      // The list again when the home leaves: Cmd+K opens empty, as before.
      if (searching) search?.close();
    };
  });
  function edit(words: string) {
    if (room) return room.onedit(words);
    if (!search) return;
    if (!searching) search?.open(true);
    search?.edit(words);
    const url = location.pathname + location.search + location.hash;
    if (kept() !== null) {
      history.replaceState({ ...fields(), [WORDS]: words }, "", url);
      return;
    }
    if (!words.trim()) return;
    shown = true;
    // Where the list was, kept on its own entry for the way back.
    history.replaceState({ ...fields(), [SCROLL]: scrollY }, "", url);
    history.pushState(
      { ...inAppEntry(history.state), [WORDS]: words },
      "",
      url,
    );
    scrollTo({ top: 0 });
  }
  /** × and Esc: back to the list (Back pops the search's entry; with none, the search just closes). */
  function leave() {
    if (room) return room.onedit("");
    if (kept() !== null) history.back();
    else if (searching) search?.close();
  }
</script>

<label
  data-home-search
  data-searching={searching ? "" : undefined}
  class={cn(
    HOME_SEARCH,
    "cursor-text pr-1 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring has-[:focus-visible]:outline-solid",
  )}
  >{#if searching && $view.loading}<Spinner
      class="size-5 shrink-0"
    />{:else}<Icon icon="search-md" class="size-5 shrink-0" />{/if}<input
    bind:this={input}
    type="text"
    aria-label={room?.label ?? text("search")}
    autocomplete="off"
    spellcheck="false"
    enterkeyhint="search"
    data-1p-ignore
    placeholder={room?.placeholder ?? placeholder ?? text("searchPlaceholder")}
    value={words}
    class="h-full min-w-0 flex-1 bg-transparent text-lg text-foreground outline-hidden placeholder:text-muted-foreground"
    oninput={(event) => edit(event.currentTarget.value)}
    onkeydown={(event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        leave();
        event.currentTarget.blur();
      } else if (event.key === "Enter" && !event.isComposing) {
        // The phone's keyboard "Buscar": the results are already on screen, so it only hides the keyboard.
        event.preventDefault();
        event.currentTarget.blur();
      }
    }}
  />{#if words}<IconButton
      label={room?.clear ?? text("searchClear")}
      size="icon"
      data-home-search-clear
      class="shrink-0 rounded-full text-muted-foreground"
      onclick={() => {
        leave();
        input?.focus();
      }}><Icon icon="x" class="size-5" /></IconButton
    >{/if}</label
>
