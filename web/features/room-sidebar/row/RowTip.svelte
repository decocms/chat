<script lang="ts">
  import type { Snippet } from "svelte";
  import Tooltip from "../../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../../lib/studio/TooltipTrigger.svelte";
  /** The row's tooltip: its lines, the first one bolder. `row` gets the attributes of the tooltip's trigger. */
  let {
    lines,
    disabled,
    row,
  }: {
    lines: readonly string[];
    disabled: boolean;
    row: Snippet<[Record<string, unknown>]>;
  } = $props();
</script>

<Tooltip delayDuration={400} {disabled}>
  <TooltipTrigger>
    {#snippet child({ props })}{@render row(props)}{/snippet}
  </TooltipTrigger>
  <TooltipContent
    side="right"
    sideOffset={6}
    class="flex max-w-64 flex-col gap-0.5 text-left text-balance"
    >{#each lines as line, index (index)}<span
        class={index ? "font-normal opacity-80" : "font-semibold"}>{line}</span
      >{/each}</TooltipContent
  >
</Tooltip>
