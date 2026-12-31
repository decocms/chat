<script lang="ts">
  import { holdMusic } from "./holdMusic";
  import HoldMusicCard from "./HoldMusicCard.svelte";
  import type { Stage } from "./stage.svelte";

  /** Alone in the call: deco.records plays on this tab until someone comes (holdMusic.ts). */
  let { stage }: { stage: Stage } = $props();
  const music = $derived(stage.props.music ?? holdMusic());
</script>

<div class="flex shrink-0 justify-center px-3 pt-2">
  <HoldMusicCard {music} compact={!stage.props.fill} t={stage.props.t} />
</div>
