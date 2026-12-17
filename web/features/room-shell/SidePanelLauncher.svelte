<script lang="ts">
  import { tick } from "svelte";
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
    /** Esc: the column closes (as its ◫ does), and the keyboard goes back to the room bar's ◫. */
    onclose(): void;
  } = $props();
  // Opened with ◫ (or the last tab's ×, whose button is gone): the keyboard goes to the first pane, not past the chat
  // and the composer that come before the launcher in the page.
  function takeFocus(node: HTMLElement) {
    node.addEventListener("keydown", closeOnEscape);
    const from = document.activeElement;
    if (
      !from ||
      from === document.body ||
      from.closest("[data-room-panel-toggle]")
    )
      node
        .querySelector<HTMLElement>("[data-side-panel-launcher-item]")
        ?.focus();
    return {
      destroy: () => node.removeEventListener("keydown", closeOnEscape),
    };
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

<!-- Desktop, the panel opened with ◫ and no tab open (Valls): the column, with its header (+, ◫), shows the panes as
     colored tiles in two columns, in its middle. A pick opens that pane as a tab in the column. -->
<nav
  data-side-panel-launcher
  aria-label={label}
  use:takeFocus
  class="flex min-h-full w-full items-center justify-center px-6 py-10"
>
  <section class="flex w-full max-w-sm flex-col gap-2">
    <h2 class="m-0 px-1 text-xs font-medium text-muted-foreground">{label}</h2>
    <div class="grid grid-cols-2 gap-1">
      {#each items as item (item.pane)}<button
          type="button"
          data-side-panel-launcher-item={item.pane}
          class="flex h-12 min-w-0 cursor-pointer items-center gap-3 rounded-lg border-0 bg-transparent px-2 text-left font-sans text-sm font-medium text-foreground outline-none transition-colors duration-150 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
          onclick={(event) => {
            if (event.currentTarget.isConnected) onpick(item.pane);
          }}
          ><span
            class={[
              "flex size-8 shrink-0 items-center justify-center rounded-lg",
              launcherTint(item.pane),
            ].join(" ")}><Icon icon={item.icon} size={16} /></span
          ><span class="min-w-0 flex-1 truncate">{item.label}</span
          >{#if item.count}<span
              class="text-xs text-muted-foreground tabular-nums"
              >{item.count}</span
            >{/if}</button
        >{/each}
    </div>
  </section>
</nav>
