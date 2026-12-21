<script lang="ts">
  import { mergeProps } from "bits-ui";
  import type { Snippet } from "svelte";
  import type { HTMLButtonAttributes } from "svelte/elements";
  import Tooltip from "../studio/Tooltip.svelte";
  import TooltipContent from "../studio/TooltipContent.svelte";
  import TooltipTrigger from "../studio/TooltipTrigger.svelte";
  import { cn } from "../studio/utils";
  /**
   * A button of a sidebar's top bar, beside the filter pills (FilterChip): a room's "Não lidas", Fixados and
   * search (InboxList) and the Inbox's + and search (SmartSidebar). One size in both, 26px high like the pills,
   * square when it has only an icon, ghost and muted, filled when `pressed` (Gimenes: the room's and the Inbox's
   * buttons have the same size and place, search always last). `tooltip` opens under it; `label` is its name for a
   * screen reader when the button shows no text, and the tooltip when no `tooltip` is given. A menu's trigger
   * (DropdownMenuTrigger's `child` props, the ⇅ of list-order) is spread on it: its handlers chain with the tooltip's.
   */
  let {
    label,
    tooltip,
    pressed,
    ref = $bindable(null),
    class: className,
    children,
    ...rest
  }: Omit<HTMLButtonAttributes, "aria-label" | "aria-pressed"> & {
    label: string;
    tooltip?: string;
    /** A toggle: on (filled) or off. Leave it out for a plain button. */
    pressed?: boolean;
    ref?: HTMLButtonElement | null;
    children: Snippet;
  } = $props();
</script>

<Tooltip>
  <TooltipTrigger>
    {#snippet child({ props })}<button
        bind:this={ref}
        type="button"
        {...mergeProps(props, rest)}
        aria-label={label}
        aria-pressed={pressed}
        class={cn(
          "flex h-[26px] min-w-[26px] shrink-0 cursor-pointer items-center justify-center gap-1 rounded-lg border-0 px-0 text-[11px] leading-none whitespace-nowrap has-[>span]:px-1.5",
          pressed
            ? "bg-foreground text-background"
            : "bg-transparent text-muted-foreground hover:bg-sidebar-accent hover:text-foreground",
          className,
        )}>{@render children()}</button
      >{/snippet}
  </TooltipTrigger>
  <!-- Escape is the sheet's or dialog's under it (the phone sidebar autofocuses this bar), not the tooltip's. -->
  <TooltipContent side="bottom" escapeKeydownBehavior="defer-otherwise-close"
    >{tooltip ?? label}</TooltipContent
  >
</Tooltip>
