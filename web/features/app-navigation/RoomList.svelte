<script lang="ts">
  import type { Facts } from "../../../shared/state/types";
  import { badge, roomRow } from "../../../shared/state/select";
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
    facts,
    now,
    current = null,
    lang,
    onhome,
    onnavigate,
  }: {
    rooms: readonly RoomSummary[];
    dms?: readonly DmEntry[];
    /** The state module's facts: each row's red number and news (`roomRow`). */
    facts: Facts;
    now: number;
    /** The open room's id; null on Home. */
    current?: string | null;
    lang: HomeLanguage;
    onhome: () => void;
    onnavigate: (target: RoomTarget) => void;
  } = $props();
</script>

{#snippet link(room: RoomSummary, dm?: DmEntry)}{@const row = roomRow(
    facts,
    room.id,
  )}
  <li>
    <RoomLink
      {room}
      {dm}
      selfLabel={homeText(lang, "you")}
      news={row?.news ?? null}
      waiting={row?.red ?? 0}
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
        waiting={badge(facts, "all")}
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
