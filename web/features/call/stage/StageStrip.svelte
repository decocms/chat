<script lang="ts">
  import type { Snippet } from "svelte";
  import type { CallPeer } from "../../../../shared/room";
  import type { TileSize } from "./people.svelte";

  /** A row of small tiles under what is on the stage. */
  let {
    people,
    tile,
    ...marks
  }: {
    people: readonly CallPeer[];
    tile: Snippet<[CallPeer, TileSize]>;
    "data-call-people"?: string;
    "data-call-strip"?: string;
  } = $props();
</script>

<div {...marks} class="flex shrink-0 justify-center gap-2 overflow-x-auto">
  {#each people as peer (peer.email)}{@render tile(peer, "small")}{/each}
</div>
