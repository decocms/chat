<script lang="ts" module>
  const none = () => {};
  const NO_MEMBERS: readonly never[] = [];
</script>

<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import Skeleton from "../../../lib/studio/Skeleton.svelte";
  import { NO_SEARCH } from "../../chat/roomSearch";
  import ListPills from "../../list-pills/ListPills.svelte";
  import ListTopBar from "../../list-pills/ListTopBar.svelte";
  import { pillMemory } from "../../list-pills/memory";
  import { ROOM_PILL_IDS } from "../../list-pills/model";
  import InboxSkeleton from "../../room-sidebar/InboxSkeleton.svelte";
  import {
    ROOM_PILLS,
    ROOM_TOP_BAR,
    roomPillRow,
  } from "../../room-sidebar/listHead";
  import SkeletonLine from "./SkeletonLine.svelte";
  import type { RoomSkeletonView } from "./view.svelte";
  /** Sidebar: the room's thread list as it will land (InboxList): the top bar (the search, always open, and the +) and
   *  the pills, drawn by the same components with the same classes and pills (room-sidebar/listHead.ts), inert, then the
   *  rows' skeleton. The room's name is in the central bar. */
  let { view, roomId }: { view: RoomSkeletonView; roomId: string | null } =
    $props();
  const bridge = () => ({
    t: view.t,
    name: (email: string) => email,
    avatarVersion: () => null,
  });
  /** The pill the loaded list opens on (InboxList), so it does not change when the room comes. */
  const openPill = () =>
    roomId ? pillMemory.room(roomId, ROOM_PILL_IDS) : "you";
</script>

<!-- The box's top row: + for a member, then ◫ (Sidebar's barActions). -->
{#snippet actions()}{#if view.member}<!-- The top bar's + (RoomNewThread), inert while the room loads. --><IconButton
      size="icon-xs"
      label={view.t("Nova thread")}><Icon icon="plus" /></IconButton
    >{/if}<IconButton size="icon" label={view.t("Recolher threads")}
    ><Icon icon="layout-left" /></IconButton
  >{/snippet}

<aside
  aria-hidden="true"
  class="hidden m-2 w-room-sidebar min-h-0 flex-col gap-6 overflow-hidden rounded-xl border border-border bg-background p-2 text-sidebar-foreground md:col-start-1 md:row-start-2 md:flex"
>
  <div
    inert
    data-room-skeleton-list
    class="-mx-2 flex min-h-0 flex-1 flex-col overflow-hidden"
  >
    <ListTopBar
      value={NO_SEARCH}
      label={view.t("Buscar na sala")}
      members={NO_MEMBERS}
      me=""
      vb={bridge()}
      action={actions}
      class={ROOM_TOP_BAR}
    />
    <ListPills
      pills={roomPillRow(ROOM_PILL_IDS, view.t)}
      active={openPill()}
      onpick={none}
      label={view.t("Threads da sala")}
      class={ROOM_PILLS}
    />
    <InboxSkeleton />
  </div>
  <div
    class="mt-auto flex flex-col gap-0.5 rounded-xl bg-sidebar-accent/50 p-1"
  >
    <div class="flex h-11 items-center gap-2.5 px-2.5">
      <Skeleton class="size-7 shrink-0 rounded-full" />
      <SkeletonLine width="w-28" height="h-2.5" />
    </div>
  </div>
</aside>
