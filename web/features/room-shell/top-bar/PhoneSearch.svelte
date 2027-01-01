<script lang="ts">
  import {
    roomSearch,
    searchOf,
    searchPlaceholder,
    type SearchFilter,
  } from "../../chat/roomSearch";
  import RoomSearchField from "../../chat/RoomSearchField.svelte";
  import type { RoomHeaderProps, Translate } from "./types";

  /** A phone's search: its field takes the place of the title, and the results are under the bar. */
  const { header, t }: Pick<RoomHeaderProps, "header"> & { t: Translate } =
    $props();
  const search = (next: SearchFilter) =>
    roomSearch.set({ room: header.room.id, ...next });
</script>

<RoomSearchField
  value={searchOf(roomSearch.current, header.room.id)}
  onchange={search}
  members={header.room.members}
  me={header.room.me}
  placeholder={searchPlaceholder(header.room.book, t)}
  vb={header.vb}
  focus
  phone
  class="h-11 min-w-0 flex-1 pl-3 md:hidden"
/>
