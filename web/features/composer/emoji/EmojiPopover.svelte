<script lang="ts">
  import type { Snippet } from "svelte";
  import Popover from "../../../lib/studio/Popover.svelte";
  import PopoverContent from "../../../lib/studio/PopoverContent.svelte";
  import PopoverTrigger from "../../../lib/studio/PopoverTrigger.svelte";
  import type { Translate } from "../../../lib/translate";
  import EmojiGrid from "../EmojiGrid.svelte";
  import type { EmojiOpening, TriggerProps } from "./opening.svelte";
  /** The picker on a computer: a popover anchored to the button. It flips and shifts to stay on screen, so the
   *  composer's opens upward. */
  let {
    opening,
    t,
    account,
    trigger,
    side,
    align,
    data,
  }: {
    opening: EmojiOpening;
    t: Translate;
    account: string | undefined;
    trigger: Snippet<[TriggerProps]> | undefined;
    side: "top" | "bottom" | "left" | "right";
    align: "start" | "center" | "end";
    data: Record<`data-${string}`, string | undefined>;
  } = $props();
</script>

<Popover bind:open={opening.open}>
  {#if trigger}<PopoverTrigger>
      {#snippet child({ props })}{@render trigger(
          opening.trigger(props),
        )}{/snippet}
    </PopoverTrigger>{/if}
  <PopoverContent
    {side}
    {align}
    sideOffset={6}
    collisionPadding={8}
    aria-label={t("Emoji")}
    data-emoji-picker="popover"
    data-instant={opening.keyboard || undefined}
    {...data}
    onOpenAutoFocus={opening.opened}
    onCloseAutoFocus={opening.closed}
    class="flex w-88 max-w-[calc(100vw-16px)] flex-col gap-2 p-3 font-sans text-sm text-foreground duration-150 ease-out data-instant:animate-none"
  >
    <EmojiGrid
      {t}
      {account}
      bind:search={opening.search}
      bind:grid={opening.grid}
      onpick={opening.choose}
    />
  </PopoverContent>
</Popover>
