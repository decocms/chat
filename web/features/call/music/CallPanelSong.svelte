<script lang="ts">
  import { holdMusic, type HoldMusic } from "../holdMusic";

  /** The hold music while I am alone (holdMusic.ts): its song under the call's place, with a small spinning disc. */
  let {
    music,
  }: {
    /** The gallery gives its own; the app's is holdMusic(). */
    music?: HoldMusic;
  } = $props();
  const player = $derived((music ?? holdMusic()).state);
  const view = $derived($player);
</script>

{#if view.playing && view.song}<span
    data-hold-music-panel
    class="flex min-w-0 items-center gap-1 text-xs text-muted-foreground"
    ><span
      aria-hidden="true"
      class="size-3 shrink-0 animate-[spin_4s_linear_infinite] rounded-full bg-(image:--vb-vinyl) motion-reduce:animate-none"
    ></span><span class="truncate">{view.song.title}</span></span
  >{/if}
