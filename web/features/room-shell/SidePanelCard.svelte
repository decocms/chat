<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { DocumentPane } from "../documents/types";
  import { onPress } from "./side-panel/press";
  import { launcherTint, type SidePanelItem } from "./sidePanel";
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
  const pick = (pane: DocumentPane) => onPress(() => onpick(pane));
</script>

<!-- Desktop, the panel closed and no tab open: every item of the right panel beside the chat, a colored tile and its
     name, one per row (the column's launcher has the same tiles, Valls). Nothing is in a ⋮ (AGENTS.md, rule 14). A
     click opens that pane, with Equipe as the second tab. -->
<nav
  data-side-panel-card
  aria-label={label}
  class="flex w-full flex-col gap-0.5 rounded-xl border border-border bg-background p-2"
>
  <span class="px-2 pt-1.5 pb-2 text-xs text-muted-foreground">{label}</span>
  {#each items as item (item.pane)}<Button
      variant="menu"
      data-room-pane-button={item.pane}
      class="h-10 min-w-0 gap-2.5 px-2 text-foreground has-[>svg]:px-2"
      onclick={pick(item.pane)}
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
