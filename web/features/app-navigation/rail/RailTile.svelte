<script lang="ts">
  import type { Snippet } from "svelte";
  import SortableItem from "../../../lib/components/SortableItem.svelte";
  import { cn } from "../../../lib/studio/cn";
  import type { RailTile } from "./drawing";
  /** One item of the rail that a drag moves: a room, or a folder with its rooms. Neighbours of one colour share a
   *  tinted backdrop. */
  let {
    tile,
    index,
    named,
    target,
    children,
  }: {
    tile: RailTile;
    index: number;
    named: boolean;
    /** A dragged room is over it: let go to put it in. */
    target: boolean;
    children: Snippet;
  } = $props();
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
    tile.tint && [tile.tint, !named && "px-1.5"],
    tile.tint && !tile.joinsBefore && "rounded-t-2xl pt-1.5",
    tile.tint && !tile.joinsAfter && "rounded-b-2xl pb-1.5",
    tile.joinsAfter && "pb-2.5",
  )}
>
  {#if tile.entry.kind === "room"}<div
      data-rail-target={target || undefined}
      class={cn(
        "rounded-xl outline-offset-2",
        target && "outline-2 outline-solid outline-foreground",
      )}
    >
      {@render children()}
    </div>{:else}{@render children()}{/if}
</SortableItem>
