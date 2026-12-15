<script lang="ts" module>
  /** The two lists of the smart Inbox's sidebar on a computer (approved mock v5, item 3). */
  export type SmartSidebarTab = "all" | "dms" | "unread";
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import SidebarHeader from "../../lib/components/SidebarHeader.svelte";
  import ToggleGroup from "../../lib/studio/ToggleGroup.svelte";
  import ToggleGroupItem from "../../lib/studio/ToggleGroupItem.svelte";
  /**
   * The home's sidebar on a computer with the smart Inbox (approved mock v5): one selector at its
   * top, Todas | DMs | Não lidas (Gimenes #12814; it was Conversas | DMs and a +). The rail's cube is the Inbox (the smart Inbox's room), so the
   * sidebar has no Inbox row. Conversas is one flat list, newest first: the threads for you and your rooms
   * (InboxNav `rooms`). DMs is the DM list (DmNav). From the selector of Pamela's "uma navegação" (#1225), with two
   * tabs. Only the chosen list is drawn: the other has no row in the page (no focus, no j/k, no screen reader).
   */
  let {
    mode,
    unreadCount = 0,
    dmsCount = 0,
    t,
    onpick,
    chats,
    dms,
  }: {
    mode: SmartSidebarTab;
    /** The threads and DMs unread for you: Unread's red number. */
    unreadCount?: number;
    /** The DMs with something new: the DMs tab's red number. */
    dmsCount?: number;
    t: (pt: string, vars?: Record<string, string | number>) => string;
    onpick: (tab: SmartSidebarTab) => void;
    /** The threads you follow and your DMs (InboxNav): all of them, or only what is unread. */
    chats: Snippet<["all" | "unread"]>;
    /** The DM list (DmNav). */
    dms: Snippet;
  } = $props();
  // Each tab fits its label and "99+" side by side, never squeezed (Gimenes #12792), and the + beside them keeps its
  // size (#12809): each tab is as wide as its label and pill (flex-auto, no wrap) and shares what is left; the + never
  // shrinks.
  // All | DMs | Unread (Gimenes #12814), no +: each tab as wide as its label and pill (flex-auto, no wrap).
  const tabs = $derived([
    { id: "all" as const, label: t("Todas"), count: 0 },
    { id: "dms" as const, label: t("DMs"), count: dmsCount },
    { id: "unread" as const, label: t("Não lidas"), count: unreadCount },
  ]);
</script>

<div data-home-sidebar={mode} class="flex min-h-0 flex-1 flex-col">
  <SidebarHeader class="md:pr-2 md:pl-2"
    ><ToggleGroup
      type="single"
      variant="segmented"
      aria-label={t("Lista da barra lateral")}
      data-home-tabs
      class="min-w-0 flex-1"
      bind:value={
        () => mode,
        (next) => {
          // A click on the chosen tab sends "": the tab stays.
          if (
            (next === "all" || next === "dms" || next === "unread") &&
            next !== mode
          )
            onpick(next);
        }
      }
      >{#each tabs as tab (tab.id)}<ToggleGroupItem
          value={tab.id}
          data-home-tab={tab.id}
          class="min-w-fit flex-auto gap-1.5 px-2.5 text-[13px] whitespace-nowrap data-[variant=segmented]:flex-auto"
          >{tab.label}{#if tab.count}<span
              data-home-tab-count
              class="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-none font-semibold text-destructive-foreground tabular-nums"
              >{tab.count > 99 ? "99+" : tab.count}</span
            >{/if}</ToggleGroupItem
        >{/each}</ToggleGroup
    ></SidebarHeader
  >
  {#each tabs as tab (tab.id)}{#if mode === tab.id}<div
        data-home-pane={tab.id}
        data-active
        class="flex min-h-0 flex-1 flex-col pt-3"
      >
        {#if tab.id === "dms"}{@render dms()}{:else}{@render chats(tab.id)}{/if}
      </div>{/if}{/each}
</div>
