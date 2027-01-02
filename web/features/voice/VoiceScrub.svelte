<script lang="ts">
  import type { ChatBridge } from "../../app/chatTypes";
  import { cn } from "../../lib/studio/cn";
  import type { Playback } from "./playback.svelte";
  import { waveHead, waveLine } from "./wave";
  import { positionText } from "./words";

  /** The waveform, which is also the slider of the position. The line is drawn two times: whole, and as far as the sound
   *  went. */
  let {
    playback,
    ms,
    wave,
    said,
    t,
    headClass,
    class: className,
  }: {
    playback: Playback;
    ms: number;
    wave: readonly number[];
    /** What is said at the position, for a person who picks a place with the keyboard. */
    said?: string;
    t: ChatBridge["t"];
    /** The playhead's edge, in the color that is under it. */
    headClass: string;
    class: string;
  } = $props();
  let width = $state.raw(0),
    height = $state.raw(0);
  const line = $derived(waveLine(wave, width, height));
  const head = $derived(
    waveHead(width, ms ? Math.min(1, playback.pos / ms) : 0),
  );
</script>

<div
  role="slider"
  tabindex="0"
  aria-label={t("Posição do áudio")}
  aria-valuemin={0}
  aria-valuemax={Math.round(ms / 100) / 10}
  aria-valuenow={Math.round(playback.pos / 100) / 10}
  aria-valuetext={positionText(playback.pos, ms, t, said)}
  data-voice-scrub
  bind:clientWidth={width}
  bind:clientHeight={height}
  class={cn(
    "min-w-0 cursor-pointer touch-pan-y rounded-lg focus-visible:outline-2 focus-visible:outline-ring",
    className,
  )}
  onkeydown={playback.onkeydown}
  onpointerdown={playback.onpointerdown}
  onpointermove={playback.onpointermove}
  onpointerup={playback.onpointerup}
  onpointercancel={playback.onpointercancel}
>
  <svg
    aria-hidden="true"
    width={width || 1}
    height={height || 1}
    class="pointer-events-none block"
  >
    <path
      d={line}
      fill="none"
      stroke-width="3"
      stroke-linecap="round"
      class="stroke-muted-foreground/60"
    />
    {#if playback.started}<svg
        width={head}
        height={height || 1}
        class="overflow-hidden"
        ><path
          d={line}
          fill="none"
          stroke-width="3"
          stroke-linecap="round"
          class="stroke-foreground"
        /></svg
      ><circle
        data-voice-head
        cx={head}
        cy={height / 2}
        r="6.5"
        stroke-width="2"
        class={cn("fill-foreground", headClass)}
      />{/if}
  </svg>
</div>
