<script lang="ts" module>
  /** The three lists of the home's sidebar on a computer (Pamela's "uma navegação", step 1). */
  export type HomeSidebarTab = "threads" | "rooms" | "dms";
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import SidebarHeader from "../../lib/components/SidebarHeader.svelte";
  import ToggleGroup from "../../lib/studio/ToggleGroup.svelte";
  import ToggleGroupItem from "../../lib/studio/ToggleGroupItem.svelte";
  import { cn } from "../../lib/studio/utils";
  /**
   * The home's sidebar on a computer (Pamela, Inbox "uma navegação", 2026-12-14): a selector at its top, Threads |
   * Salas | DMs, in place of Inbox v3's slide between the DMs and the Inbox. Threads is the Inbox's list (`/?inbox`,
   * InboxNav), Salas your rooms and groups (RoomsNav), DMs the DM list (DmNav). Same width as a room's sidebar, one
   * scroll each, the user center pinned under them (AppShell). Only the chosen list shows; the others stay mounted
   * (they keep their scroll) but hidden and inert: no focus, no j/k, no screen reader.
   */
  let {
    mode,
    count = 0,
    t,
    onpick,
    action,
    threads,
    rooms,
    dms,
  }: {
    mode: HomeSidebarTab;
    /** The threads unread for you: the Threads tab's red number (the rail's). */
    count?: number;
    t: (pt: string, vars?: Record<string, string | number>) => string;
    onpick: (tab: HomeSidebarTab) => void;
    /** The header's action after the selector (the DM list's + to start a conversation). */
    action?: Snippet;
    /** The Inbox's list (InboxNav). */
    threads: Snippet;
    /** Your rooms and groups (RoomsNav). */
    rooms: Snippet;
    /** The DM list (DmNav). */
    dms: Snippet;
  } = $props();
  const tabs = $derived([
    { id: "threads" as const, label: t("Threads"), list: threads },
    { id: "rooms" as const, label: t("Salas"), list: rooms },
    { id: "dms" as const, label: t("DMs"), list: dms },
  ]);
</script>

<div data-home-sidebar={mode} class="flex min-h-0 flex-1 flex-col">
  <SidebarHeader class="md:pr-2 md:pl-2"
    ><ToggleGroup
      type="single"
      variant="segmented"
      size="sm"
      aria-label={t("Lista da barra lateral")}
      data-home-tabs
      class="min-w-0 flex-1"
      bind:value={
        () => mode,
        (next) => {
          // A click on the chosen tab sends "": the tab stays.
          if (
            (next === "threads" || next === "rooms" || next === "dms") &&
            next !== mode
          )
            onpick(next);
        }
      }
      >{#each tabs as tab (tab.id)}<ToggleGroupItem
          value={tab.id}
          data-home-tab={tab.id}
          class="flex-1 gap-1.5 px-2 text-xs data-[variant=segmented]:flex-1"
          >{tab.label}{#if tab.id === "threads" && count}<span
              data-home-tab-count
              class="min-w-4 rounded-full bg-destructive px-1 text-center text-[10px] leading-4 font-semibold text-destructive-foreground tabular-nums"
              >{count > 99 ? "99+" : count}</span
            >{/if}</ToggleGroupItem
        >{/each}</ToggleGroup
    >{@render action?.()}</SidebarHeader
  >
  {#each tabs as tab (tab.id)}<div
      data-home-pane={tab.id}
      data-active={mode === tab.id || undefined}
      inert={mode !== tab.id}
      class={cn(
        "min-h-0 flex-1 flex-col pt-3",
        mode === tab.id ? "flex" : "hidden",
      )}
    >
      {@render tab.list()}
    </div>{/each}
</div>
