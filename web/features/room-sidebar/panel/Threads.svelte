<script lang="ts">
  import type { SidebarProps } from "../../../app/sidebar";
  import PinnedItems from "../../pins/PinnedItems.svelte";
  import InboxList from "../InboxList.svelte";
  import BarActions from "./BarActions.svelte";
  import type { SidebarPanel } from "./panel.svelte";
  /** The room's threads, with its pinned items and its call. */
  let { at, panel }: { at: SidebarProps; panel: SidebarPanel } = $props();
  /** The room's call, while one is on. */
  const liveCall = $derived(at.call);
  const lang = () => (at.locale?.startsWith("en") ? "en" : "pt");
  const hasActions = () =>
    at.room.members.includes(at.room.me) || !!at.onpin || !!at.onclosebar;
</script>

<div class="contents">
  <InboxList
    scopedForYou={at.scopedForYou}
    room={panel.room}
    thread={at.thread}
    vb={at.vb}
    lang={lang()}
    drafts={panel.unsent}
    sending={panel.sending}
    onopen={panel.open}
    search={at.search}
    onjump={at.onjump}
    {pinned}
    onmenu={panel.openMenu}
    menuThread={panel.menu?.id}
    action={hasActions() ? actions : undefined}
    beforeRows={liveCall ? callBanner : undefined}
    roomIcon={at.roomIcon}
  />
</div>
{#snippet actions(fab = false)}<BarActions {fab} {at} {panel} />{/snippet}
{#snippet callBanner()}{#if liveCall}<div class="px-2 py-2 max-md:hidden">
      {@render liveCall()}
    </div>{/if}{/snippet}
<!-- Pinned on top of the threads, on a phone too: InboxList's "Fixados" block (thread 88ee3af0, m12181). People & agents is a pane beside the chat. -->
{#snippet pinned()}<PinnedItems
    room={at.room}
    session={at.pins}
    send={at.send}
    request={at.request}
    onopenfile={at.onopenpinfile}
    onopenapp={at.onopenpinapp}
    activeApp={at.activePinApp}
    t={at.vb.t}
  />{/snippet}
