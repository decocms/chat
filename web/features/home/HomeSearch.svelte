<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import { cn } from "../../lib/studio/cn";
  import type { SearchSession } from "../app-navigation/search";
  import { homeText, type HomeLanguage } from "./copy";
  import { createHomeSearch } from "./search/searchPlace.svelte";
  import { HOME_SEARCH } from "./shape";
  /**
   * The phone home's search field, in place (Gimenes, deco.chat msg 4159): no dialog. It drives the same session as
   * Cmd+K (search.ts, opened `inline`), and the home draws its results where its list was (HomeSearchResults).
   * search/searchPlace.svelte.ts keeps its words in the browser's history.
   */
  const props: {
    search: SearchSession;
    lang: HomeLanguage;
    /** The home stays built under the page it opened (HomePanel `away`): the search waits until it is back. */
    away?: boolean;
    /** Something else closes the search (the phone's bar, ← beside it): × only takes the words away. */
    stays?: boolean;
  } = $props();
  const view = $derived(props.search.state);
  const place = createHomeSearch(
    () => props,
    () => view.current,
  );
  let input = $state.raw<HTMLInputElement | null>(null);
  const edit = (event: Event & { currentTarget: HTMLInputElement }) =>
    place.edit(event.currentTarget.value);
  const leaveOrHideKeyboard = (
    event: KeyboardEvent & { currentTarget: HTMLInputElement },
  ) => {
    if (event.key === "Escape") {
      event.preventDefault();
      place.leave();
      event.currentTarget.blur();
    } else if (event.key === "Enter" && !event.isComposing) {
      // The phone's keyboard "Buscar": the results are already on screen, so it only hides the keyboard.
      event.preventDefault();
      event.currentTarget.blur();
    }
  };
  const clear = () => {
    if (props.stays) place.edit("");
    else place.leave();
    input?.focus();
  };
</script>

<label
  data-home-search
  data-searching={place.searching ? "" : undefined}
  class={cn(
    HOME_SEARCH,
    "cursor-text pr-1 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring has-[:focus-visible]:outline-solid",
  )}
  >{#if place.searching && view.current.loading}<Spinner
      class="size-5 shrink-0"
    />{:else}<Icon icon="search-md" class="size-5 shrink-0" />{/if}<input
    bind:this={input}
    type="text"
    aria-label={homeText(props.lang, "search")}
    autocomplete="off"
    spellcheck="false"
    enterkeyhint="search"
    data-1p-ignore
    placeholder={homeText(props.lang, "searchPlaceholder")}
    value={place.words}
    class="h-full min-w-0 flex-1 bg-transparent text-lg text-foreground outline-hidden placeholder:text-muted-foreground"
    oninput={edit}
    onkeydown={leaveOrHideKeyboard}
  />{#if place.words}<IconButton
      label={homeText(props.lang, "searchClear")}
      size="icon"
      data-home-search-clear
      class="shrink-0 rounded-full text-muted-foreground"
      onclick={clear}><Icon icon="x" class="size-5" /></IconButton
    >{/if}</label
>
