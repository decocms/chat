<script lang="ts">
  import SectionHeader from "../room-sidebar/SectionHeader.svelte";
  import { createApplicationCopy } from "../application/copy";
  import type { HomeLanguage } from "../home/copy";
  import { favoriteRooms } from "../home/model";
  import { roomRow } from "../../../shared/state/select";
  import type { AppNavigationSession } from "./controller";
  import FavoriteStar from "./FavoriteStar.svelte";
  import RoomLink from "./RoomLink.svelte";
  import { roomMenuTrigger } from "./roomMenuTrigger";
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
  const personal = $derived(controller.personal.state),
    facts = $derived(controller.personal.facts),
    starred = $derived(controller.rooms.starred);
  const uid = $props.id();
  const t = $derived(createApplicationCopy(lang));
  const rooms = $derived(favoriteRooms($personal.me?.books ?? [], $starred));
</script>

{#if rooms.length}<section
    data-favorite-rooms
    aria-labelledby="{uid}-favorites"
    class="flex shrink-0 flex-col max-md:hidden"
  >
    <SectionHeader title={t("Favoritos")} id="{uid}-favorites" />
    <ul class="m-0 flex list-none flex-col gap-0.5 p-0">
      {#each rooms as room (room.id)}{@const row = roomRow($facts, room.id)}
        <li
          data-favorite-room={room.id}
          class="group/favorite relative"
          use:roomMenuTrigger={(trigger, point) =>
            controller.openMenu(room.id, trigger, point)}
        >
          <RoomLink
            {room}
            news={row?.news ?? null}
            waiting={row?.red ?? 0}
            now={$personal.now}
            {lang}
            selected={false}
            onnavigate={controller.callbacks.navigate}
          />
          <FavoriteStar
            {controller}
            {lang}
            roomId={room.id}
            class="absolute inset-y-0 right-1.5 my-auto bg-sidebar opacity-0 group-focus-within/favorite:opacity-100 group-hover/favorite:opacity-100 [@media(hover:none)]:opacity-100"
          />
        </li>{/each}
    </ul>
  </section>{/if}
