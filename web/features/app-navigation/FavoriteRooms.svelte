<script lang="ts" module>
  const NONE: readonly RoomSummary[] = [];
</script>

<script lang="ts">
  import SectionHeader from "../room-sidebar/SectionHeader.svelte";
  import { createApplicationCopy } from "../application/copy";
  import type { HomeLanguage } from "../home/copy";
  import { favoriteRooms, type RoomSummary } from "../home/model";
  import { roomRow } from "../../../shared/state/select";
  import type { AppNavigationSession } from "./controller";
  import FavoriteRoom from "./dms/FavoriteRoom.svelte";
  /**
   * "Favoritos": the rooms you starred, by name, on top of the desktop
   * sidebar when the Inbox is open (not in a room, a DM or Você: Pedro, #831),
   * so a room you use a lot is one click away. The star at a row's end (on hover or focus) takes it out. A
   * right-click opens the room's menu, as on the rail. No star, no section.
   * Phones do not draw it.
   */
  let {
    controller,
    lang,
  }: {
    controller: AppNavigationSession;
    lang: HomeLanguage;
  } = $props();
  const {
    personal: { state: personal, facts },
  } = $derived(controller);
  const uid = $props.id();
  const title = () => createApplicationCopy(lang)("Favoritos");
  const rooms = $derived(
    personal.current.me ? favoriteRooms(personal.current.me.books) : NONE,
  );
</script>

{#if rooms.length}<section
    data-favorite-rooms
    aria-labelledby="{uid}-favorites"
    class="flex shrink-0 flex-col max-md:hidden"
  >
    <SectionHeader title={title()} id="{uid}-favorites" />
    <ul class="m-0 flex list-none flex-col gap-0.5 p-0">
      {#each rooms as room (room.id)}<FavoriteRoom
          {controller}
          {room}
          row={roomRow(facts.current, room.id)}
          now={personal.current.now}
          {lang}
        />{/each}
    </ul>
  </section>{/if}
