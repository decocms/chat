<script lang="ts">
  import type { RecordSong } from "../../../../shared/schemas";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { songCover } from "../holdMusic";

  /** The spinning disc, with the song's cover as its label. */
  let {
    song,
    playing,
    compact,
  }: { song: RecordSong | null; playing: boolean; compact: boolean } = $props();
</script>

<span
  aria-hidden="true"
  class={[
    "relative grid shrink-0 place-items-center rounded-full bg-(image:--vb-vinyl) shadow-lg ring-1 ring-call-foreground/15",
    compact ? "size-10" : "size-12",
    "animate-[spin_4s_linear_infinite] motion-reduce:animate-none",
    !playing && "[animation-play-state:paused]",
  ]}
>
  {#if song}<img
      src={songCover(song)}
      alt=""
      class="size-[46%] rounded-full object-cover"
    />{:else}<span
      class="grid size-[46%] place-items-center rounded-full bg-call-button text-call-muted-foreground"
      ><Icon icon="music-note-01" size={10} /></span
    >{/if}
  <span class="absolute size-1 rounded-full bg-call-chip"></span>
</span>
