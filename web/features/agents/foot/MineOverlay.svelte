<script lang="ts">
  import type { Snippet } from "svelte";
  import Drawer from "../../../lib/studio/Drawer.svelte";
  import DrawerContent from "../../../lib/studio/DrawerContent.svelte";
  import Popover from "../../../lib/studio/Popover.svelte";
  import PopoverContent from "../../../lib/studio/PopoverContent.svelte";
  import { roomAgentText } from "../roomCopy";
  /** Your agents over the page: a bottom sheet, or a popover beside `anchor`. */
  let {
    open = $bindable(),
    sheet,
    anchor,
    lang,
    children,
  }: {
    open: boolean;
    sheet: boolean;
    anchor?: HTMLElement | null;
    lang: "pt" | "en";
    children: Snippet;
  } = $props();
</script>

{#if sheet}<Drawer bind:open
    ><DrawerContent
      side="bottom"
      closeLabel={roomAgentText(lang, "close")}
      class="gap-3 overflow-y-auto px-4 pt-1 pb-4 font-sans text-foreground"
      >{@render children()}</DrawerContent
    ></Drawer
  >{:else}<Popover bind:open
    >{#if open}<PopoverContent
        customAnchor={anchor ?? undefined}
        side="left"
        align="start"
        sideOffset={8}
        class="w-80 max-w-[calc(100vw-16px)] p-2 font-sans text-foreground"
        >{@render children()}</PopoverContent
      >{/if}</Popover
  >{/if}
