<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLButtonAttributes } from "svelte/elements";
  import { cn } from "../studio/utils";
  /**
   * A list's filter pill, one tab of a `role="tablist"` row: a room sidebar's "Pra você | Todas | Done" (InboxList)
   * and the home Inbox's "Pra você | DMs" (SmartSidebar; Pamela, as the desktop app's `filter_chip`). Separate
   * round pills, the chosen one filled, as tall as the icon buttons beside them (26px): one compact row.
   */
  let {
    active,
    class: className,
    children,
    ...rest
  }: HTMLButtonAttributes & {
    active: boolean;
    children: Snippet;
  } = $props();
</script>

<button
  type="button"
  role="tab"
  aria-selected={active}
  {...rest}
  class={cn(
    "flex h-[26px] shrink-0 cursor-pointer items-center rounded-full whitespace-nowrap border border-sidebar-border px-2 text-[11px] leading-none",
    active
      ? "bg-foreground text-background"
      : "bg-muted text-foreground hover:bg-accent",
    className,
  )}>{@render children()}</button
>
