<script lang="ts">
  import type { Snippet } from "svelte";
  import type { CallPeer } from "../../../../shared/room";
  import type { StagePeople, TileSize } from "./people.svelte";

  /** Everyone in the call, each tile as big as the stage allows (layout.ts). */
  let {
    people,
    tile,
  }: { people: StagePeople; tile: Snippet<[CallPeer, TileSize]> } = $props();
</script>

<div
  data-call-people
  bind:clientWidth={people.width}
  bind:clientHeight={people.height}
  class={[
    "flex min-h-0 flex-1 flex-wrap justify-center gap-2 [container-type:size]",
    people.grid.scroll
      ? "content-start overflow-y-auto"
      : "content-center items-center",
  ]}
>
  {#each people.list as peer (peer.email)}{@render tile(peer, "grid")}{/each}
</div>
