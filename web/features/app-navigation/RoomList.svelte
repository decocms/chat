<script lang="ts">
  import type { MeResult } from "../../../shared/schemas";
  import { needsYouHere } from "../waits/model";
  import SectionHeader from "../room-sidebar/SectionHeader.svelte";
  import {
    orderedRooms,
    type DmEntry,
    type RoomSummary,
    type RoomTarget,
  } from "../home/model";
  import { homeText, type HomeLanguage } from "../home/copy";
  import HomeRow from "./HomeRow.svelte";
  import RoomLink from "./RoomLink.svelte";
  /**
   * Home, every room in the rail's order, then your DMs (`dms`), each with the
   * rail's RoomAvatar (unread dot, ✻, waits). The phone's room switcher sheet
   * draws it.
   */
  let {
    rooms,
    dms = [],
    me,
    seen,
    now,
    current = null,
    lang,
    onhome,
    onnavigate,
  }: {
    rooms: readonly RoomSummary[];
    dms?: readonly DmEntry[];
    /** Your waits and their counts (/api/me): each room's StateBadge. */
    me: Pick<MeResult, "waits" | "counts">;
    seen: Record<string, number>;
    now: number;
    /** The open room's id; null on Home. */
    current?: string | null;
    lang: HomeLanguage;
    onhome: () => void;
    onnavigate: (target: RoomTarget) => void;
  } = $props();
</script>

{#snippet link(room: RoomSummary, dm?: DmEntry)}<li>
    <RoomLink
      {room}
      {dm}
      selfLabel={homeText(lang, "you")}
      seen={seen[room.id] ?? 0}
      waiting={needsYouHere(me, room.id)}
      {now}
      {lang}
      variant="list"
      selected={current === room.id}
      {onnavigate}
    />
  </li>{/snippet}

<nav aria-label={homeText(lang, "switchRoom")} class="min-h-0 overflow-y-auto">
  <ul class="m-0 list-none space-y-0.5 p-0">
    <li>
      <HomeRow
        variant="list"
        selected={!current}
        waiting={needsYouHere(me)}
        {lang}
        {onhome}
      />
    </li>
    {#each orderedRooms(rooms) as room (room.id)}{@render link(room)}{/each}
    {#if dms.length}<li class="mt-3">
        <SectionHeader level={4} title={homeText(lang, "dms")} />
      </li>
      {#each dms as dm (dm.room.id)}{@render link(dm.room, dm)}{/each}{/if}
  </ul>
</nav>
