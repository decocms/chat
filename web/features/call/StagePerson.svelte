<script lang="ts">
  import type { CallPeer } from "../../../shared/room";
  import CallTile from "./CallTile.svelte";
  import StageStrip from "./StageStrip.svelte";
  import { without } from "./people";
  import type { Stage } from "./stage.svelte";

  /** One person on the stage: the others in a row under it. */
  let { stage, peer }: { stage: Stage; peer: CallPeer } = $props();
  const others = $derived(without(stage.people, peer.email));
</script>

<div
  class="flex min-h-0 flex-1 items-center justify-center [container-type:size]"
>
  <CallTile {stage} {peer} size="big" />
</div>
{#if stage.people.length > 1}<StageStrip
    {stage}
    people={others}
    data-call-strip=""
  />{/if}
