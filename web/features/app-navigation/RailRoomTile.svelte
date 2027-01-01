<script lang="ts">
  import type { RoomSummary } from "../home/model";
  import type { Rail } from "./rail.svelte";
  import RailRoom from "./RailRoom.svelte";
  /** A room of the rail, in a folder or outside one, with its news and its red number. */
  let {
    rail,
    room,
    onBlock,
  }: {
    rail: Rail;
    room: RoomSummary;
    /** On a folder's block or a tinted backdrop. */
    onBlock: boolean;
  } = $props();
</script>

<RailRoom
  {room}
  lang={rail.lang}
  now={rail.now}
  selected={rail.isCurrent(room.id)}
  news={rail.row(room.id)?.news ?? null}
  waiting={rail.row(room.id)?.red ?? 0}
  named={rail.named}
  {onBlock}
  onnavigate={rail.controller.callbacks.navigate}
  onmenu={rail.controller.openMenu}
/>
