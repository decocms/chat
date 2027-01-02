<script lang="ts">
  import { MediaQuery } from "svelte/reactivity";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import ListPills from "../list-pills/ListPills.svelte";
  import { pillsPlace } from "../list-pills/place.svelte";
  import ListTopBar from "../list-pills/ListTopBar.svelte";
  import { createThreadList } from "./list/list.svelte";
  import ListBody from "./list/ListBody.svelte";
  import ListFoot from "./list/ListFoot.svelte";
  import PinnedBlock from "./list/PinnedBlock.svelte";
  import type { InboxListProps } from "./list/types";
  import { ROOM_PILLS, ROOM_TOP_BAR } from "./listHead";
  /** The room's threads as an inbox: chips, then one row per thread (inbox.ts). */
  const props: InboxListProps = $props();
  const phone = new MediaQuery(MOBILE_QUERY, false);
  const list = createThreadList(
    () => props,
    () => phone.current,
  );
  // With the phone's bar they are in its drawer.
  const place = pillsPlace();
  const elsewhere = $derived(phone.current && !!place?.on);
  const here = {
    get pills() {
      return list.pills;
    },
    get active() {
      return list.pill.active;
    },
    pick: (id: string) => list.pill.pick(id as typeof list.pill.active),
  };
  $effect(() => (elsewhere ? place?.show(here) : undefined));
</script>

<svelte:window onkeydown={list.key} />
<div data-sidebar-inbox class="-mx-2 flex min-h-0 min-w-0 flex-1 flex-col">
  <!-- The top bar and the pills (version B, msg 4745). A phone starts at the pills, with the home's floating +: its one
       search is the magnifier in the room's top bar (RoomHeader), which finds thread titles and messages. -->
  {#if phone.current}{@render props.action?.(true)}{:else}<ListTopBar
      bind:value={() => list.words, list.search}
      label={props.vb.t("Buscar na sala")}
      members={props.room.members}
      me={props.room.me}
      vb={props.vb}
      action={props.action}
      class={ROOM_TOP_BAR}
    />{/if}
  {#if !list.searching && !elsewhere}<ListPills
      pills={list.pills}
      active={list.pill.active}
      onpick={list.pill.pick}
      label={props.vb.t("Threads da sala")}
      still={props.most !== undefined}
      class={ROOM_PILLS}
    />{/if}
  {@render props.beforeRows?.()}
  <!-- The one part that scrolls (desktop and phone): the bar and the pills above stay in place. Its own scroller (#869). -->
  <div
    data-inbox-scroll
    {@attach list.view.scrolls}
    class="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto overscroll-contain pb-2 max-md:pb-24 [overflow-anchor:none] [--sidebar-sticky-top:0px]"
  >
    {#if props.pinned && !list.searching}<PinnedBlock
        pins={list.pins}
        count={props.room.pins?.length}
        items={props.pinned}
        vb={props.vb}
      />{/if}
    <!-- Results ↔ list: one short fade (CSS), not a cut. -->
    {#key list.searching}<ListBody {list} at={props} />{/key}
    <ListFoot {list} scope={props.scopedForYou} vb={props.vb} />
  </div>
</div>
