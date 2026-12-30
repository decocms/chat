<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLButtonAttributes } from "svelte/elements";
  import Tooltip from "../studio/Tooltip.svelte";
  import TooltipContent from "../studio/TooltipContent.svelte";
  import TooltipTrigger from "../studio/TooltipTrigger.svelte";
  import { cn } from "../studio/utils";
  /**
   * A list's filter pill, one tab of a `role="tablist"` row (list-pills/ListPills): the Inbox's Pra você, DMs, Não
   * lidas, Esperando você and Abertas, a room's Pra você, Todas, Não lidas and Fixados (version B; Gimenes, deco.chat
   * df22340d msg 4745). Separate round pills, the chosen one filled, 26px high: one compact row. On a phone (max-md)
   * 36px high with a 44px hit area (`after:`, `h-touch`) that reaches half of an 8px gap on each side (Gimenes,
   * df22340d msg 4924). `tooltip` says what the pill lists (Gimenes: every button of the sidebar's bar has one).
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
      "relative flex h-[26px] shrink-0 cursor-pointer items-center rounded-full whitespace-nowrap border border-sidebar-border px-2 text-[11px] leading-none max-md:h-9 max-md:px-3 max-md:text-xs max-md:after:absolute max-md:after:-inset-x-1 max-md:after:top-1/2 max-md:after:h-touch max-md:after:-translate-y-1/2 max-md:after:content-['']",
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
