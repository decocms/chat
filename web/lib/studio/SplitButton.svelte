<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ButtonVariants } from "./button";
  import ButtonGroup from "./ButtonGroup.svelte";
  import type { SplitButtonMenuItem } from "./split-button";
  import SplitButtonMenu from "./SplitButtonMenu.svelte";
  import SplitButtonPrimary from "./SplitButtonPrimary.svelte";
  import { cn } from "./cn";

  /** A primary action with an attached menu half. Without `items`, a plain button. */
  let {
    variant = "default",
    size = "default",
    pulse = false,
    items,
    menuAriaLabel,
    class: className,
    ...primary
  }: {
    label: string;
    onclick?: () => void;
    variant?: ButtonVariants["variant"];
    size?: ButtonVariants["size"];
    /** Disables the primary half ONLY, so a control whose main action is unavailable can still offer its menu. */
    disabled?: boolean;
    /** Shows a spinner in the primary half and swallows its clicks. */
    loading?: boolean;
    /** Tooltip on the primary half, shown even while it is disabled. */
    tooltip?: string;
    icon?: Snippet;
    /** Breathing brightness on the whole control; static dimming without motion. */
    pulse?: boolean;
    /** With no items the chevron half is not rendered at all. */
    items?: SplitButtonMenuItem[];
    /** Accessible name for the chevron trigger. Required: this package is i18n-free. */
    menuAriaLabel: string;
    class?: string;
  } = $props();
</script>

<ButtonGroup
  class={cn(
    pulse &&
      "animate-pulse-brightness motion-reduce:animate-none motion-reduce:opacity-80",
    className,
  )}
>
  <SplitButtonPrimary
    {...primary}
    {variant}
    {size}
    joined={Boolean(items?.length)}
  />

  {#if items?.length}
    <SplitButtonMenu {items} label={menuAriaLabel} {variant} {size} />
  {/if}
</ButtonGroup>
