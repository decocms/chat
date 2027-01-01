<script lang="ts" module>
  /** Emojis per grid row. */
  const COLUMNS = 8;
  const CELL =
    "inline-flex size-full cursor-pointer scroll-mt-7 items-center justify-center rounded-md text-xl leading-none outline-none hover:bg-accent focus-visible:bg-accent focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:-outline-offset-2";
</script>

<script lang="ts">
  import { emojiRows, type EmojiItem } from "../emojiCatalog";
  import { emojiLabel, emojiTitle } from "./words";
  /** Emojis in rows: a group of the grid, or what the search found. A row off screen skips layout and paint
   *  (content-visibility). */
  let {
    items,
    named,
    onpick,
  }: {
    items: readonly EmojiItem[];
    /** Every name is loaded (emojiLabel). */
    named: boolean;
    onpick: (emoji: string) => void;
  } = $props();
  // One handler for all: the grid has about 1,900 of these buttons.
  const pick = (event: { currentTarget: HTMLElement }) =>
    onpick(event.currentTarget.dataset.emoji!);
</script>

{#each emojiRows(items, COLUMNS) as row, index (index)}<div
    data-emoji-row
    class="grid h-9 grid-cols-8 [content-visibility:auto]"
  >
    {#each row as item (item.emoji)}<button
        type="button"
        data-emoji={item.emoji}
        aria-label={emojiLabel(item, named)}
        title={emojiTitle(item, named)}
        class={CELL}
        onclick={pick}>{item.emoji}</button
      >{/each}
  </div>{/each}
