<script lang="ts">
  import type { Snippet } from "svelte";
  import Button from "./Button.svelte";
  import type { ComboboxOption } from "./combobox";
  import Icon from "./Icon.svelte";
  import { cn } from "./cn";

  /** What opens a Combobox: the chosen option on a button, or the caller's own drawing. */
  let {
    attributes,
    option,
    placeholder = "Select...",
    triggerClassName,
    width = "w-[200px]",
    renderTrigger,
    ariaLabel,
  }: {
    /** What the popover puts on its trigger. */
    attributes: Record<string, unknown>;
    option: ComboboxOption | undefined;
    placeholder?: string;
    triggerClassName?: string;
    width?: string;
    renderTrigger?: Snippet<[ComboboxOption | undefined]>;
    ariaLabel?: string;
  } = $props();
</script>

{#if renderTrigger}
  <div {...attributes} class={cn("cursor-pointer", triggerClassName)}>
    {@render renderTrigger(option)}
  </div>
{:else}
  <Button
    {...attributes}
    variant="outline"
    role="combobox"
    aria-label={ariaLabel}
    class={cn(
      "justify-between rounded-[var(--vb-studio-control-radius,0.625rem)]",
      width,
      triggerClassName,
    )}
  >
    {option ? option.label : placeholder}
    <Icon icon="chevron-selector-vertical" class="opacity-50" />
  </Button>
{/if}
