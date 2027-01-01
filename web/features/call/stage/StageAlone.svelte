<script lang="ts">
  import type { Translate } from "../../../lib/translate";
  import { holdMusic, type HoldMusic } from "../holdMusic";
  import HoldMusicCard from "../HoldMusicCard.svelte";

  /** Alone in the call: deco.records plays on this tab until someone comes (holdMusic.ts). */
  let {
    music,
    compact,
    t,
  }: {
    /** Tests and the gallery give their own; the app's is holdMusic(). */
    music?: HoldMusic;
    compact: boolean;
    t: Translate;
  } = $props();
  const player = $derived(music ?? holdMusic());
</script>

<div class="flex shrink-0 justify-center px-3 pt-2">
  <HoldMusicCard music={player} {compact} {t} />
</div>
