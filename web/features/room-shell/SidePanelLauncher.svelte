<script lang="ts">
  import { tick } from "svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { DocumentPane } from "../documents/types";
  import { launcherTint, type SidePanelItem } from "./sidePanel";
  let {
    items,
    label,
    onpick,
    onclose,
  }: {
    items: readonly SidePanelItem[];
    /** The section's heading ("Abrir nesta sala"), also the launcher's accessible name. */
    label: string;
    onpick(pane: DocumentPane): void;
    /** Esc: the launcher closes (as ◫ does), and the keyboard goes back to the room bar's ◫. */
    onclose(): void;
  } = $props();
  // Opened with ◫ (or the last tab's ×, whose button is gone): the keyboard goes to the first pane, not past the chat
  // and the composer that come before the launcher in the page.
  function takeFocus(node: HTMLElement) {
    const from = document.activeElement;
    if (
      !from ||
      from === document.body ||
      from.closest("[data-room-panel-toggle]")
    )
      node
        .querySelector<HTMLElement>("[data-side-panel-launcher-item]")
        ?.focus();
  }
  function closeOnEscape(event: KeyboardEvent) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    onclose();
    void tick().then(() =>
      document
        .querySelector<HTMLElement>("[data-room-bar] [data-room-panel-toggle]")
        ?.focus(),
    );
  }
</script>

<!-- Desktop, the panel opened with ◫ and no tab open (Valls): a card floating at the room's top right (RoomLayoutFrame)
     with a muted heading, then one row per item, stacked: a small tinted icon tile and its name (Valls). It takes no
     column, so the chat and the composer keep the room's width. A pick opens that pane in the column. -->
<nav
  data-side-panel-launcher
  aria-label={label}
  use:takeFocus
  onkeydown={closeOnEscape}
  class="flex w-full flex-col gap-0.5 p-2"
>
  <span class="px-2 pt-1.5 pb-2 text-xs text-muted-foreground">{label}</span>
  {#each items as item (item.pane)}<Button
      variant="menu"
      data-side-panel-launcher-item={item.pane}
      class="h-10 min-w-0 gap-2.5 px-2 text-foreground has-[>svg]:px-2"
      onclick={(event) => {
        if (event.currentTarget.isConnected) onpick(item.pane);
      }}
      ><span
        class={[
          "flex size-7 shrink-0 items-center justify-center rounded-md",
          launcherTint(item.pane),
        ].join(" ")}><Icon icon={item.icon} size={16} /></span
      ><span class="min-w-0 flex-1 truncate text-left">{item.label}</span
      >{#if item.count}<span class="text-xs text-muted-foreground tabular-nums"
          >{item.count}</span
        >{/if}</Button
    >{/each}
</nav>
