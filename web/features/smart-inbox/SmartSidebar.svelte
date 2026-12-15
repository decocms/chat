<script lang="ts" module>
  /** The two lists of the smart Inbox's sidebar on a computer (approved mock v5, item 3). */
  export type SmartSidebarTab = "chats" | "dms";
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import SidebarHeader from "../../lib/components/SidebarHeader.svelte";
  import ToggleGroup from "../../lib/studio/ToggleGroup.svelte";
  import ToggleGroupItem from "../../lib/studio/ToggleGroupItem.svelte";
  /**
   * The home's sidebar on a computer with the smart Inbox (approved mock v5): one selector at its
   * top, Conversas | DMs, then the + of a new message. The rail's cube is the Inbox (the smart Inbox's room), so the
   * sidebar has no Inbox row. Conversas is one flat list, newest first: the threads for you and your rooms
   * (InboxNav `rooms`). DMs is the DM list (DmNav). From the selector of Pamela's "uma navegação" (#1225), with two
   * tabs. Only the chosen list is drawn: the other has no row in the page (no focus, no j/k, no screen reader).
   */
  let {
    mode,
    chatsCount = 0,
    dmsCount = 0,
    t,
    onpick,
    action,
    chats,
    dms,
  }: {
    mode: SmartSidebarTab;
    /** The threads unread for you: Conversas' red number. */
    chatsCount?: number;
    /** The DMs with something new: the DMs tab's red number. */
    dmsCount?: number;
    t: (pt: string, vars?: Record<string, string | number>) => string;
    onpick: (tab: SmartSidebarTab) => void;
    /** The header's action after the selector (the + to start a conversation). */
    action?: Snippet;
    /** The threads for you and your rooms (InboxNav `rooms`). */
    chats: Snippet;
    /** The DM list (DmNav). */
    dms: Snippet;
  } = $props();
  // Each tab fits its label and "99+" side by side, never squeezed (Gimenes #12792): the default height, px-3, a gap
  // before the pill and no wrap; the selector itself never gets narrower than its tabs.
  const tabs = $derived([
    {
      id: "chats" as const,
      label: t("Conversas"),
      list: chats,
      count: chatsCount,
    },
    { id: "dms" as const, label: t("DMs"), list: dms, count: dmsCount },
  ]);
</script>

<div data-home-sidebar={mode} class="flex min-h-0 flex-1 flex-col">
  <SidebarHeader class="md:pr-2 md:pl-2"
    ><ToggleGroup
      type="single"
      variant="segmented"
      aria-label={t("Lista da barra lateral")}
      data-home-tabs
      class="min-w-fit flex-1"
      bind:value={
        () => mode,
        (next) => {
          // A click on the chosen tab sends "": the tab stays.
          if ((next === "chats" || next === "dms") && next !== mode)
            onpick(next);
        }
      }
      >{#each tabs as tab (tab.id)}<ToggleGroupItem
          value={tab.id}
          data-home-tab={tab.id}
          class="min-w-fit flex-1 gap-2 px-3 text-sm whitespace-nowrap data-[variant=segmented]:flex-1"
          >{tab.label}{#if tab.count}<span
              data-home-tab-count
              class="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-none font-semibold text-destructive-foreground tabular-nums"
              >{tab.count > 99 ? "99+" : tab.count}</span
            >{/if}</ToggleGroupItem
        >{/each}</ToggleGroup
    >{@render action?.()}</SidebarHeader
  >
  {#each tabs as tab (tab.id)}{#if mode === tab.id}<div
        data-home-pane={tab.id}
        data-active
        class="flex min-h-0 flex-1 flex-col pt-3"
      >
        {@render tab.list()}
      </div>{/if}{/each}
</div>
