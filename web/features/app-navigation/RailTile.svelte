<script lang="ts">
  import SortableItem from "../../lib/components/SortableItem.svelte";
  import { cn } from "../../lib/studio/cn";
  import type { Rail } from "./rail.svelte";
  import type { RailTile } from "./railDrawing";
  import RailFolderTile from "./RailFolderTile.svelte";
  import RailRoomTile from "./RailRoomTile.svelte";
  /** One item of the rail that a drag moves: a room, or a folder with its rooms. */
  let {
    rail,
    tile,
    index,
  }: {
    rail: Rail;
    tile: RailTile;
    index: number;
  } = $props();
  const into = () => rail.drag.into === tile.id;
</script>

<SortableItem
  sortId={tile.id}
  {index}
  role="listitem"
  data-rail-item={tile.id}
  data-rail-kind={tile.entry.kind}
  data-tint-run={tile.tint ? "" : undefined}
  class={cn(
    "shrink-0",
    !tile.first && !tile.joinsBefore && "mt-2.5",
    tile.tint && [tile.tint, !rail.named && "px-1.5"],
    tile.tint && !tile.joinsBefore && "rounded-t-2xl pt-1.5",
    tile.tint && !tile.joinsAfter && "rounded-b-2xl pb-1.5",
    tile.joinsAfter && "pb-2.5",
  )}
>
  {#if tile.entry.kind === "room"}<div
      data-rail-target={into() || undefined}
      class={cn(
        "rounded-xl outline-offset-2",
        into() && "outline-2 outline-solid outline-foreground",
      )}
    >
      <RailRoomTile {rail} room={tile.entry.room} onBlock={!!tile.tint} />
    </div>{:else}<RailFolderTile
      {rail}
      entry={tile.entry}
      target={into()}
    />{/if}
</SortableItem>
