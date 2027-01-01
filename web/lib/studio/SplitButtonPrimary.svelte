<script lang="ts">
  import type { Snippet } from "svelte";
  import Button from "./Button.svelte";
  import type { ButtonVariants } from "./button";
  import Spinner from "./Spinner.svelte";
  import { splitFocusRing } from "./split-button";
  import Tooltip from "./Tooltip.svelte";
  import TooltipContent from "./TooltipContent.svelte";
  import TooltipTrigger from "./TooltipTrigger.svelte";
  import { cn } from "./cn";

  /** The main action of a SplitButton. `joined`: a menu half follows it. */
  const props: {
    label: string;
    onclick?: () => void;
    variant: ButtonVariants["variant"];
    size: ButtonVariants["size"];
    disabled?: boolean;
    loading?: boolean;
    tooltip?: string;
    icon?: Snippet;
    joined: boolean;
  } = $props();
</script>

{#snippet primary()}
  <Button
    type="button"
    variant={props.variant}
    size={props.size}
    disabled={props.disabled ?? false}
    aria-busy={props.loading || undefined}
    onclick={props.loading ? undefined : props.onclick}
    class={cn(
      splitFocusRing(props.variant),
      props.joined && "rounded-r-none border-r border-current/20",
    )}
  >
    {#if props.loading}<Spinner size="xs" />{:else}{@render props.icon?.()}{/if}
    {props.label}
  </Button>
{/snippet}

{#if props.tooltip}
  <Tooltip>
    <!-- When the primary is disabled, the wrapper takes focus so the tooltip stays reachable by keyboard. -->
    <TooltipTrigger>
      {#snippet child({ props: trigger })}
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <span
          {...trigger}
          class={cn(
            "inline-flex rounded-lg outline-none",
            splitFocusRing(props.variant),
            props.disabled && "cursor-not-allowed",
          )}
          tabindex={props.disabled ? 0 : undefined}
          role={props.disabled ? "button" : undefined}
          aria-disabled={props.disabled || undefined}
        >
          {@render primary()}
        </span>
      {/snippet}
    </TooltipTrigger>
    <TooltipContent>{props.tooltip}</TooltipContent>
  </Tooltip>
{:else}
  {@render primary()}
{/if}
