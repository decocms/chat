<script lang="ts">
  import type { RoomRow } from "../../../../shared/state/select";
  import type { HomeLanguage } from "../../home/copy";
  import type { RoomSummary } from "../../home/model";
  import type { AppNavigationSession } from "../controller";
  import FavoriteStar from "../FavoriteStar.svelte";
  import RoomLink from "../RoomLink.svelte";
  import { roomMenuTrigger, type MenuPoint } from "../roomMenuTrigger";
  /** A room in Favoritos: its row, its star (on hover or focus) and its menu (a right-click). */
  let {
    controller,
    room,
    row,
    now,
    lang,
  }: {
    controller: AppNavigationSession;
    room: RoomSummary;
    /** Its row in the state module: its number and its news. */
    row: RoomRow | null;
    now: number;
    lang: HomeLanguage;
  } = $props();
  const openMenu = (trigger: HTMLElement, point?: MenuPoint) =>
    controller.openMenu(room.id, trigger, point);
</script>

<li
  data-favorite-room={room.id}
  class="group/favorite relative"
  use:roomMenuTrigger={openMenu}
>
  <RoomLink
    {room}
    news={row?.news ?? null}
    waiting={row?.red ?? 0}
    {now}
    {lang}
    onnavigate={controller.callbacks.navigate}
  />
  <FavoriteStar
    {controller}
    {lang}
    roomId={room.id}
    class="absolute inset-y-0 right-1.5 my-auto bg-sidebar opacity-0 group-focus-within/favorite:opacity-100 group-hover/favorite:opacity-100 [@media(hover:none)]:opacity-100"
  />
</li>
