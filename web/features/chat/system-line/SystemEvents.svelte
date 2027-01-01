<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ChatMessage } from "../../../app/chatTypes";
  import Popover from "../../../lib/studio/Popover.svelte";
  import PopoverContent from "../../../lib/studio/PopoverContent.svelte";
  import type { HoverPopover } from "./hover.svelte";
  /** The popover of a run: each line, one flat row per line (Gimenes: a list, no accordion), and who saw it. */
  let {
    id,
    lines,
    event,
    seen,
    hover,
    anchor,
  }: {
    id: string;
    lines: readonly ChatMessage[];
    event: Snippet<[ChatMessage]>;
    /** "Visto por …", or "". */
    seen: () => string;
    hover: HoverPopover;
    /** The run's button. */
    anchor: HTMLElement | null;
  } = $props();
  const focusIn = (event: Event) => {
    if (!hover.byKeyboard()) event.preventDefault();
  };
  const focusBack = (event: Event) => {
    event.preventDefault();
    if (hover.byKeyboard()) anchor?.focus();
  };
  /** The button's own click opens and closes it. */
  const keepOnButton = (event: Event) => {
    if (event.target instanceof Node && anchor?.contains(event.target))
      event.preventDefault();
  };
</script>

<Popover bind:open={() => hover.open, hover.set}
  >{#if hover.open}<PopoverContent
      {id}
      customAnchor={anchor}
      side="bottom"
      align="center"
      sideOffset={4}
      collisionPadding={8}
      trapFocus={false}
      data-system-popover
      onOpenAutoFocus={focusIn}
      onCloseAutoFocus={focusBack}
      onInteractOutside={keepOnButton}
      onpointerenter={hover.inside}
      onpointerleave={hover.leave}
      class="w-96 max-w-[calc(100vw-16px)] p-0 font-sans text-xs"
    >
      <ol
        class="m-0 flex max-h-80 list-none flex-col overflow-y-auto overscroll-contain p-1.5"
      >
        {#each lines as line (line.id)}{@render event(line)}{/each}
      </ol>
      {#if seen()}<p
          data-system-seen
          class="m-0 border-t border-border px-3 py-2 text-muted-foreground"
        >
          {seen()}
        </p>{/if}
    </PopoverContent>{/if}</Popover
>
