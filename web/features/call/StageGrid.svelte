<script lang="ts">
  import CallTile from "./CallTile.svelte";
  import type { Stage } from "./stage.svelte";

  /** Everyone in the call, each tile as big as the stage allows (layout.ts). */
  let { stage }: { stage: Stage } = $props();
</script>

<div
  data-call-people
  bind:clientWidth={stage.gridWidth}
  bind:clientHeight={stage.gridHeight}
  class={[
    "flex min-h-0 flex-1 flex-wrap justify-center gap-2 [container-type:size]",
    stage.grid.scroll
      ? "content-start overflow-y-auto"
      : "content-center items-center",
  ]}
>
  {#each stage.people as peer (peer.email)}<CallTile
      {stage}
      {peer}
      size="grid"
    />{/each}
</div>
