<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import type { DocumentPane } from "../documents/types";
  import { launcherTint, type SidePanelItem } from "./sidePanel";
  let {
    items,
    label,
    hint,
    onpick,
  }: {
    items: readonly SidePanelItem[];
    /** The section's heading ("Abrir nesta sala"), also the launcher's accessible name. */
    label: string;
    /** The line under the items: what the column shows. */
    hint: string;
    onpick(pane: DocumentPane): void;
  } = $props();
</script>

<!-- Desktop, the panel opened with ◫ and no item picked (Valls): the column shows the room's items as tiles, each with
     its icon and its name, instead of the last pane. A pick opens that pane in the column. -->
<nav
  data-side-panel-launcher
  aria-label={label}
  class="flex min-h-full w-full items-center justify-center px-6 py-10"
>
  <div class="flex w-full max-w-sm flex-col gap-6">
    <section class="flex flex-col gap-2">
      <h2 class="px-1 text-xs font-medium text-muted-foreground">{label}</h2>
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
    <p class="px-1 text-center text-xs text-muted-foreground">{hint}</p>
  </div>
</nav>
