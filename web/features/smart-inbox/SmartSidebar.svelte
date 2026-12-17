<script lang="ts" module>
  /** The two lists of the smart Inbox's sidebar on a computer (approved mock v5, item 3). */
  export type SmartSidebarTab = "all" | "dms";
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import SidebarHeader from "../../lib/components/SidebarHeader.svelte";
  import FilterChip from "../../lib/components/FilterChip.svelte";
  /**
   * The home's sidebar on a computer with the smart Inbox (approved mock v5): one row of filter pills at its
   * top, Pra você | DMs (Gimenes #12814, #12842; it was Conversas | DMs and a +). The rail's cube is the Inbox (the smart Inbox's room), so the
   * sidebar has no Inbox row. Conversas is one flat list, newest first: the threads for you and your rooms
   * (InboxNav `rooms`). DMs is the DM list (DmNav `flat`: Pra você's pattern, one list by time). From the selector of Pamela's "uma navegação" (#1225), with two
   * tabs. Only the chosen list is drawn: the other has no row in the page (no focus, no j/k, no screen reader).
   */
  let {
    mode,
    t,
    onpick,
    action,
    chats,
    dms,
    pinned,
  }: {
    /** "chat", the Inbox, pinned on top of both tabs (ChatPinned; mock chat-inbox-v3, item 4). */
    pinned?: Snippet;
    mode: SmartSidebarTab;
    t: (pt: string, vars?: Record<string, string | number>) => string;
    onpick: (tab: SmartSidebarTab) => void;
    /** The + of a new DM (NewMessage), at the row's end on both tabs, never squeezed (Gimenes #12887). */
    action?: Snippet;
    /** The threads you follow and your DMs (InboxNav). */
    chats: Snippet;
    /** The DM list (DmNav). */
    dms: Snippet;
  } = $props();
  // Pra você | DMs (Gimenes #12842: no Não lidas tab), then the + of a new DM
  // (#12887; Pra você is always unread first, then by time). The tabs are the room sidebar's filter pills (FilterChip,
  // as InboxList's), with no summed unread number (Pamela, as the desktop app, chat-desktop#210): the rows keep their
  // own numbers and the rail's cube its badge. Each pill is as wide as its label, never squeezed (#12792); the + is a
  // 32px square at the row's end, never shrinking (#12873).
  // Where the list comes in from when the tab changes: from the right going to a tab on the right, else the left.
  let enter = $state<"left" | "right" | null>(null);
  let shown: SmartSidebarTab | null = null;
  $effect.pre(() => {
    const next = mode;
    if (shown && shown !== next) {
      const order = ["all", "dms"];
      enter = order.indexOf(next) > order.indexOf(shown) ? "right" : "left";
    }
    shown = next;
  });
  const tabs = $derived([
    { id: "all" as const, label: t("Pra você") },
    { id: "dms" as const, label: t("DMs") },
  ]);
</script>

<div data-home-sidebar={mode} class="flex min-h-0 flex-1 flex-col">
  <SidebarHeader class="md:pr-2 md:pl-2"
    ><div
      role="tablist"
      aria-label={t("Lista da barra lateral")}
      data-home-tabs
      class="flex w-fit shrink-0 gap-1"
    >
      {#each tabs as tab (tab.id)}<FilterChip
          active={mode === tab.id}
          data-home-tab={tab.id}
          onclick={() => {
            if (tab.id !== mode) onpick(tab.id);
          }}>{tab.label}</FilterChip
        >{/each}
    </div>
    <span class="min-w-0 flex-1" aria-hidden="true"></span>{#if action}<span
        data-home-tabs-action
        class="flex size-8 shrink-0 items-center justify-center [&_button]:size-8"
        >{@render action()}</span
      >{/if}</SidebarHeader
  >
  {#each tabs as tab (tab.id)}{#if mode === tab.id}<div
        data-home-pane={tab.id}
        data-active
        data-enter={enter ?? undefined}
        class={[
          "flex min-h-0 flex-1 flex-col pt-3",
          // The list comes in from the side of the tab you went to, fading in (Gimenes #12852). No motion with
          // prefers-reduced-motion, nor on the first draw.
          enter &&
            "animate-in duration-200 ease-out [--tw-enter-opacity:0] motion-reduce:animate-none",
          enter === "right" && "[--tw-enter-translate-x:0.75rem]",
          enter === "left" && "[--tw-enter-translate-x:-0.75rem]",
        ]}
      >
        {@render pinned?.()}{#if tab.id === "dms"}{@render dms()}{:else}{@render chats()}{/if}
      </div>{/if}{/each}
</div>
