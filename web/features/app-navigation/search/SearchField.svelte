<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import { homeText, type HomeLanguage } from "../../home/copy";
  import type { SearchSession } from "../search";
  import { KEY_CLASS } from "./look";
  /** The field of Cmd+K: what you type, and the arrows and Enter that move in the results and open one. */
  let {
    search,
    lang,
    active,
    live,
    ref = $bindable(null),
  }: {
    search: SearchSession;
    lang: HomeLanguage;
    /** The highlighted result's element id. */
    active: string | undefined;
    /** False once this opening is no longer the one on screen. */
    live: () => boolean;
    ref?: HTMLInputElement | null;
  } = $props();
  const view = $derived(search.state);
  const { query, loading } = $derived(view.current);
  const write = (event: Event & { currentTarget: HTMLInputElement }) => {
    if (live() && event.currentTarget.isConnected)
      search.edit(event.currentTarget.value);
  };
  const walk = (event: KeyboardEvent & { currentTarget: HTMLElement }) => {
    if (!live() || !event.currentTarget.isConnected) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      search.move(event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      search.activate();
    }
  };
</script>

<div class="flex h-14 shrink-0 items-center gap-3 border-b border-border px-4">
  {#if loading}<Spinner class="size-5 text-muted-foreground" />{:else}<Icon
      icon="search-md"
      class="size-5 shrink-0 text-muted-foreground"
    />{/if}
  <input
    bind:this={ref}
    role="combobox"
    aria-label={homeText(lang, "search")}
    aria-autocomplete="list"
    aria-haspopup="grid"
    aria-expanded="true"
    aria-controls="room-results"
    aria-activedescendant={active}
    autocomplete="off"
    spellcheck="false"
    data-1p-ignore
    placeholder={homeText(lang, "searchPlaceholder")}
    value={query}
    class="h-full min-w-0 flex-1 bg-transparent text-base outline-hidden placeholder:text-muted-foreground"
    oninput={write}
    onkeydown={walk}
  />
  <span class="max-md:hidden"><kbd class={KEY_CLASS}>Esc</kbd></span>
</div>
