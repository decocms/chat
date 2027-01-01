<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  import EmojiRows from "./EmojiRows.svelte";
  import type { EmojiGroup } from "./list.svelte";
  /** One group of the grid: its name, which stays at the top while you scroll it, and its emojis. */
  let {
    group,
    name,
    named,
    sheet,
    onpick,
  }: {
    group: EmojiGroup;
    /** None for the fixed set, which shows while the list loads. */
    name: string | undefined;
    named: boolean;
    sheet: boolean;
    onpick: (emoji: string) => void;
  } = $props();
</script>

<section data-emoji-category={group.key}>
  {#if name !== undefined}<h3
      class={cn(
        "sticky top-0 z-10 flex h-7 items-center px-1 text-xs font-medium text-muted-foreground",
        sheet ? "bg-background" : "bg-popover",
      )}
    >
      {name}
    </h3>{/if}
  <EmojiRows items={group.items} {named} {onpick} />
</section>
