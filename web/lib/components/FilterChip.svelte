<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLButtonAttributes } from "svelte/elements";
  import Tooltip from "../studio/Tooltip.svelte";
  import TooltipContent from "../studio/TooltipContent.svelte";
  import TooltipTrigger from "../studio/TooltipTrigger.svelte";
  import { cn } from "../studio/utils";
  /**
   * A list's filter pill, one tab of a `role="tablist"` row: a room sidebar's "Pra você | Todas" (InboxList)
   * and the home Inbox's "Pra você | DMs" (SmartSidebar; Pamela, as the desktop app's `filter_chip`). Separate
   * round pills, the chosen one filled, as tall as the icon buttons beside them (26px, SidebarBarButton): one
   * compact row. `tooltip` says what the pill lists (Gimenes: every button of the sidebar's bar has one).
   */
  let {
    active,
    tooltip,
    class: className,
    children,
    ...rest
  }: HTMLButtonAttributes & {
    active: boolean;
    /** What the pill lists, under it on hover and focus. */
    tooltip?: string;
    children: Snippet;
  } = $props();
  const classes = $derived(
    cn(
      "flex h-[26px] shrink-0 cursor-pointer items-center rounded-full whitespace-nowrap border border-sidebar-border px-2 text-[11px] leading-none",
      active
        ? "bg-foreground text-background"
        : "bg-muted text-foreground hover:bg-accent",
      className,
    ),
  );
</script>

{#if tooltip}<Tooltip>
    <TooltipTrigger>
      {#snippet child({ props })}<button
          type="button"
          role="tab"
          aria-selected={active}
          {...props}
          {...rest}
          class={classes}>{@render children()}</button
        >{/snippet}
    </TooltipTrigger>
    <!-- Escape is the sheet's or dialog's under it (the phone sidebar autofocuses this bar), not the tooltip's. -->
    <TooltipContent side="bottom" escapeKeydownBehavior="defer-otherwise-close"
      >{tooltip}</TooltipContent
    >
  </Tooltip>{:else}<button
    type="button"
    role="tab"
    aria-selected={active}
    {...rest}
    class={classes}>{@render children()}</button
  >{/if}
