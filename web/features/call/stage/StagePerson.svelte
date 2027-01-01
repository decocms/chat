<script lang="ts">
  import type { Snippet } from "svelte";
  import type { CallPeer } from "../../../../shared/room";
  import { without } from "../people";
  import type { TileSize } from "./people.svelte";
  import StageStrip from "./StageStrip.svelte";

  /** One person on the stage: the others in a row under it. */
  let {
    peer,
    people,
    tile,
  }: {
    peer: CallPeer;
    people: readonly CallPeer[];
    tile: Snippet<[CallPeer, TileSize]>;
  } = $props();
  const others = $derived(without(people, peer.email));
</script>

<div
  class="flex min-h-0 flex-1 items-center justify-center [container-type:size]"
>
  {@render tile(peer, "big")}
</div>
{#if people.length > 1}<StageStrip
    people={others}
    {tile}
    data-call-strip=""
  />{/if}
