<script lang="ts">
  import type { RoomTint } from "../home/api";
  import { placePill } from "./tints";
  import { shownRoomTint } from "../rooms/iconTint";
  /** The open place's ring on the rail: 3 px of its color at half, 3 px out of its 36 px tile, so the tile and the top
   *  bar's pill (PlacePill) read as one (Pamela, deco.chat thread a2bc8406, mock "sidebar-box"). A room's color is the
   *  pill's; the Inbox (`round`) is purple. The parent is `relative` and as big as the tile. */
  let {
    tint,
    room,
    round = false,
  }: {
    tint: RoomTint;
    room?: { title: string; icon: string | null | undefined };
    round?: boolean;
  } = $props();
  const store = $derived(
    shownRoomTint(tint, room ?? { title: "", icon: null }),
  );
</script>

<span
  aria-hidden="true"
  data-rail-ring={$store ?? ""}
  class={[
    "pointer-events-none absolute -inset-1.5 border-3 max-md:hidden",
    round ? "rounded-full" : "rounded-2xl",
    placePill($store).rail,
  ]}
></span>
