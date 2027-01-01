<script lang="ts">
  // The emoji search and grid, inside EmojiPicker: a popover next to the 🙂 that opened it, or a phone's sheet.
  // Every emoji by category, with a jump bar like Slack's and Discord's; the list loads on the first open (its own
  // chunk) and the fixed :shortcode: set shows until then. One grid row per line: a row off screen skips layout and
  // paint (content-visibility), so the ~1900 emojis scroll smoothly.
  import Input from "../../lib/studio/Input.svelte";
  import { cn } from "../../lib/studio/cn";
  import type { Translate } from "../../lib/translate";
  import EmojiJump from "./emoji/EmojiJump.svelte";
  import EmojiRows from "./emoji/EmojiRows.svelte";
  import EmojiSection from "./emoji/EmojiSection.svelte";
  import { EmojiList } from "./emoji/list.svelte";
  import { EmojiPlace } from "./emoji/place.svelte";
  import { groupNames } from "./emoji/words";
  import { rememberEmoji } from "./emojiRecent";
  let {
    t,
    onpick,
    account,
    sheet = false,
    search = $bindable(null),
    grid = $bindable(null),
  }: {
    t: Translate;
    onpick: (value: string) => void;
    /** Whose recent emojis to show and keep (Recentes). Without it, the picker has no Recentes. */
    account?: string;
    /** In the phone's sheet (its background), not the popover. */
    sheet?: boolean;
    search?: HTMLInputElement | null;
    grid?: HTMLDivElement | null;
  } = $props();
  const names = $derived(groupNames(t));
  const list = new EmojiList(() => account);
  const place = new EmojiPlace({
    list,
    get grid() {
      return grid;
    },
    get search() {
      return search;
    },
  });
  function choose(emoji: string) {
    rememberEmoji(account, emoji);
    onpick(emoji);
  }
  function find(event: { currentTarget: HTMLInputElement }) {
    list.query = event.currentTarget.value;
    place.top();
  }
  /** Enter picks the first one; down goes into the grid. */
  function leaveSearch(event: KeyboardEvent) {
    if (event.key === "Enter" && list.first) {
      event.preventDefault();
      choose(list.first.emoji);
    } else if (event.key === "ArrowDown" && place.enter())
      event.preventDefault();
  }
</script>

<Input
  type="text"
  inputmode="search"
  bind:ref={search}
  aria-label={t("Buscar emoji…")}
  placeholder={t("Buscar emoji…")}
  value={list.query}
  oninput={find}
  onkeydown={leaveSearch}
/>
{#if list.loaded && !list.results}<EmojiJump
    groups={list.groups}
    {names}
    at={place.at}
    {t}
    onjump={place.jump}
  />{/if}
<!-- svelte-ignore a11y_no_static_element_interactions (the arrows only move focus between the emoji buttons inside) -->
<div
  bind:this={grid}
  data-emoji-grid
  data-emoji-loaded={list.loaded ? "" : undefined}
  class={cn(
    "relative -mx-1 overflow-y-auto overscroll-contain px-1",
    sheet ? "h-96 max-h-[60dvh]" : "h-72",
  )}
  onscroll={place.track}
  onkeydown={place.arrows}
>
  {#if list.results}{#if list.results.length}<EmojiRows
        items={list.results}
        named={list.loaded}
        onpick={choose}
      />{:else}<p class="px-1 py-6 text-center text-sm text-muted-foreground">
        {t("Nenhum emoji encontrado")}
      </p>{/if}{:else}{#each list.groups as group (group.key)}<EmojiSection
        {group}
        name={names[group.key]}
        named={list.loaded}
        {sheet}
        onpick={choose}
      />{/each}{/if}
</div>
