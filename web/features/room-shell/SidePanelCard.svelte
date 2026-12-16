<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { DocumentPane } from "../documents/types";
  import type { SidePanelItem } from "./sidePanel";
  let {
    items,
    label,
    onpick,
  }: {
    items: readonly SidePanelItem[];
    /** The card's heading ("Abrir nesta sala"), also its accessible name. */
    label: string;
    onpick(pane: DocumentPane): void;
  } = $props();
</script>

<!-- Desktop, no pane open: every item of the right panel, with its icon and its name, beside the chat. Nothing is in a
     ⋮ (AGENTS.md, rule 14). A click opens that pane, with Equipe as the second chip (Valls). -->
<nav
  data-side-panel-card
  aria-label={label}
  class="flex w-full flex-col gap-1 rounded-xl border border-border bg-background p-2"
>
  <span class="px-2.5 pt-1.5 pb-2 text-xs text-muted-foreground">{label}</span>
  {#each items as item (item.pane)}<Button
      variant="menu"
      data-room-pane-button={item.pane}
      aria-pressed="false"
      class="h-8 min-w-0 gap-2.5 px-2.5 text-foreground has-[>svg]:px-2.5"
      onclick={(event) => {
        if (event.currentTarget.isConnected) onpick(item.pane);
      }}
      ><Icon icon={item.icon} class="text-muted-foreground" /><span
        class="min-w-0 flex-1 truncate text-left">{item.label}</span
      >{#if item.count}<span class="text-xs text-muted-foreground tabular-nums"
          >{item.count}</span
        >{/if}</Button
    >{/each}
</nav>
