<script lang="ts">
  import type { Snippet } from "svelte";
  import { ToggleGroup as ToggleGroupPrimitive } from "bits-ui";
  import type { ToggleVariants } from "./toggle";
  import { getToggleGroupContext, toggleItemClass } from "./toggle-group";
  import Tooltip from "./Tooltip.svelte";
  import TooltipContent from "./TooltipContent.svelte";
  import TooltipTrigger from "./TooltipTrigger.svelte";

  /** Ported from @decocms/ui `ToggleGroupItem`. `tooltip` is shown on hover and names an icon-only item. */
  let {
    variant,
    size,
    tooltip,
    iconOnly = false,
    class: className,
    ref = $bindable(null),
    children,
    ...rest
  }: Omit<
    ToggleGroupPrimitive.ItemProps,
    "style" | "class" | "child" | "children"
  > &
    ToggleVariants & {
      class?: string;
      tooltip?: string;
      /** React infers this from its children; a snippet cannot be inspected, so say it. */
      iconOnly?: boolean;
      children?: Snippet;
    } = $props();

  const context = $derived(getToggleGroupContext());
  const itemVariant = $derived(context.variant || variant);
  const itemSize = $derived(context.size || size);
</script>

{#snippet item(trigger: Record<string, unknown>)}
  <ToggleGroupPrimitive.Item
    bind:ref
    aria-label={tooltip}
    {...trigger}
    data-slot="toggle-group-item"
    data-variant={itemVariant}
    data-size={itemSize}
    data-icon-only={iconOnly || undefined}
    {...rest}
    class={toggleItemClass(itemVariant, itemSize, className)}
  >
    {@render children?.()}
  </ToggleGroupPrimitive.Item>
{/snippet}

{#if tooltip}
  <Tooltip>
    <TooltipTrigger>
      {#snippet child({ props })}
        {@render item(props)}
      {/snippet}
    </TooltipTrigger>
    <TooltipContent>{tooltip}</TooltipContent>
  </Tooltip>
{:else}
  {@render item({})}
{/if}
