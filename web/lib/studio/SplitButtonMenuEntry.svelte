<script lang="ts">
  import DropdownMenuItem from "./DropdownMenuItem.svelte";
  import type { SplitButtonMenuItem } from "./split-button";
  import Tooltip from "./Tooltip.svelte";
  import TooltipContent from "./TooltipContent.svelte";
  import TooltipTrigger from "./TooltipTrigger.svelte";

  /** One row of a SplitButton's menu, with its tooltip when it has one. */
  let { item }: { item: SplitButtonMenuItem } = $props();
  const select = () => item.onSelect();
</script>

{#snippet row(attributes?: Record<string, unknown>)}
  <DropdownMenuItem {...attributes} disabled={item.disabled} onSelect={select}>
    {@render item.icon?.()}
    {item.label}
  </DropdownMenuItem>
{/snippet}

{#if item.tooltip}
  <Tooltip>
    <TooltipTrigger>
      {#snippet child({ props })}
        {@render row(props)}
      {/snippet}
    </TooltipTrigger>
    <TooltipContent side="right">{item.tooltip}</TooltipContent>
  </Tooltip>
{:else}
  {@render row()}
{/if}
