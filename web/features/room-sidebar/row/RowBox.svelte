<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "../../../lib/studio/cn";
  import { roomMenuTrigger } from "../../app-navigation/roomMenuTrigger";
  import { otherClick, ROW, ROW_ON } from "./row";
  import type { InboxRowProps } from "./types";
  /** The row's box: a link (a DM), or a button with the row's menu (a thread). */
  let {
    href,
    selected,
    keys,
    menu,
    menuOpen,
    attributes,
    onopen,
    children,
  }: Pick<
    InboxRowProps,
    "href" | "selected" | "menu" | "menuOpen" | "onopen"
  > & {
    /** The keys that open the row, for `aria-keyshortcuts`. */
    keys: string | undefined;
    /** The list's `data-*` and the tooltip's own attributes. */
    attributes: Record<string, unknown>;
    children: Snippet;
  } = $props();
  type Press = MouseEvent & { currentTarget: HTMLElement };
  function open(event: Press) {
    if (event.currentTarget.isConnected) onopen(event);
  }
  function follow(event: Press) {
    if (otherClick(event)) return;
    event.preventDefault();
    open(event);
  }
  const buttonKeys = () =>
    [menu && "Shift+F10", keys].filter(Boolean).join(" ") || undefined;
</script>

{#if href}<a
    {...attributes}
    {href}
    aria-keyshortcuts={keys}
    aria-current={selected ? "page" : undefined}
    class={cn(ROW, selected && ROW_ON)}
    onclick={follow}>{@render children()}</a
  >{:else}<button
    {...attributes}
    type="button"
    use:roomMenuTrigger={menu}
    aria-keyshortcuts={buttonKeys()}
    aria-current={selected ? "page" : undefined}
    class={cn(
      ROW,
      // A long press opens the row's menu, so on a touch screen it does not also select the title.
      menu && "pointer-coarse:select-none [-webkit-touch-callout:none]",
      (selected || menuOpen) && ROW_ON,
    )}
    onclick={open}>{@render children()}</button
  >{/if}
