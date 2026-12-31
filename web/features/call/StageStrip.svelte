<script lang="ts">
  import type { CallPeer } from "../../../shared/room";
  import CallTile from "./CallTile.svelte";
  import type { Stage } from "./stage.svelte";

  /** A row of small tiles under what is on the stage. */
  let {
    stage,
    people,
    ...marks
  }: {
    stage: Stage;
    people: readonly CallPeer[];
    "data-call-people"?: boolean;
    "data-call-strip"?: boolean;
  } = $props();
</script>

<div {...marks} class="flex shrink-0 justify-center gap-2 overflow-x-auto">
  {#each people as peer (peer.email)}<CallTile
      {stage}
      {peer}
      size="small"
    />{/each}
</div>
