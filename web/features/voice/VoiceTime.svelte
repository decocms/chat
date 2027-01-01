<script lang="ts">
  import type { ChatBridge } from "../../app/chatTypes";
  import type { Playback } from "./playback.svelte";
  import { voiceClock } from "./wave";
  import { speedText } from "./words";

  /** Under a message's waveform: the time, the "not heard" dot, what went wrong, and the speed. */
  let {
    playback,
    ms,
    locale,
    unheard = false,
    t,
  }: {
    playback: Playback;
    ms: number;
    locale: string;
    unheard?: boolean;
    t: ChatBridge["t"];
  } = $props();
  const speed = $derived(`${playback.speed.toLocaleString(locale)}x`);
</script>

<div
  class="col-start-2 flex h-5 items-center gap-1.5 text-xs text-foreground/75 tabular-nums"
>
  <span class="shrink-0"
    ><span data-voice-time
      >{voiceClock(playback.started ? playback.pos : ms)}</span
    >{#if playback.started}<span data-voice-total>{` / ${voiceClock(ms)}`}</span
      >{/if}</span
  >{#if unheard}<span
      role="img"
      aria-label={t("Não ouvida")}
      data-voice-unheard
      class="size-[7px] shrink-0 rounded-full bg-notice"
    ></span>{/if}{#if playback.failed}<span role="alert" class="truncate"
      >{t("Não deu para ouvir.")}</span
    >{/if}
  <button
    type="button"
    data-voice-speed
    aria-label={speedText(speed, t)}
    class="relative ml-auto h-5 min-w-10 shrink-0 cursor-pointer rounded-full border-0 bg-foreground/10 px-2 py-0 text-xs font-medium text-foreground tabular-nums after:absolute after:-inset-x-1 after:-top-1 after:-bottom-5 after:content-[''] focus-visible:outline-2 focus-visible:outline-ring"
    onclick={playback.nextSpeed}>{speed}</button
  >
</div>
