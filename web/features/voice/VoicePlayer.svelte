<script lang="ts">
  import { onDestroy } from "svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import { cn } from "../../lib/studio/utils";
  import { soloAudio } from "./solo";
  import { BAR_STEP, fitWave, voiceClock } from "./wave";
  /** Listens to one voice message: play, the waveform with its position, and the time. In a message ("bubble") it also
   *  has the speed; in the composer ("bar") it is the recording before you send it. The sound is not read until you
   *  play it: the length and the waveform came with the message. */
  let {
    source,
    ms,
    wave,
    look,
    label,
    t,
    locale = "pt-BR",
    unheard = false,
    onplay,
  }: {
    /** The sound: its address, or the sound itself while it is only on this device. Asked at the first play. */
    source: () => string | Blob | undefined;
    ms: number;
    /** The levels, from 0 to 1. */
    wave: readonly number[];
    look: "bubble" | "bar";
    /** The play button's name. */
    label: string;
    t: (text: string, vars?: Record<string, string | number>) => string;
    locale?: string;
    /** Nobody played it on this device yet: the dot beside the time. */
    unheard?: boolean;
    onplay?: () => void;
  } = $props();
  soloAudio();
  const SPEEDS = [1, 1.5, 2];
  /** The waveform's side space: the playhead at an end is whole. */
  const INSET = 6;
  let audio = $state<HTMLAudioElement | null>(null),
    playing = $state(false),
    failed = $state(false),
    pos = $state(0),
    speed = $state(1),
    width = $state(0),
    height = $state(0),
    dragging = false,
    frame = 0,
    owned: string | undefined,
    /** The sound this player plays: the room's copy of the message does not change it in the middle. */
    address: string | undefined;
  const count = $derived(
    Math.max(8, Math.floor((width - INSET * 2 + 2) / BAR_STEP)),
  );
  /** All the bars as one line with round ends, drawn two times: whole, and as far as the sound went. */
  const line = $derived.by(() => {
    const most = Math.min(height - 6, 30) - 3;
    return width && height
      ? fitWave(wave, count)
          .map((level, index) => {
            const tall = Math.max(0.01, level * most);
            return `M${INSET + 1.5 + index * BAR_STEP} ${((height - tall) / 2).toFixed(2)}v${tall.toFixed(2)}`;
          })
          .join("")
      : "";
  });
  const head = $derived(
    INSET + (ms ? Math.min(1, pos / ms) : 0) * ((count - 1) * BAR_STEP + 3),
  );
  const times = $derived(`${speed.toLocaleString(locale)}x`);

  function open(): boolean {
    if (!audio) return false;
    if (address) return true;
    const sound = source();
    if (!sound) return false;
    address =
      typeof sound === "string" ? sound : (owned = URL.createObjectURL(sound));
    audio.src = address;
    return true;
  }
  /** The place that you picked, once the player knows the file. */
  function place() {
    if (audio && audio.readyState > 0) audio.currentTime = pos / 1000;
  }
  function follow() {
    cancelAnimationFrame(frame);
    if (!playing || !audio) return;
    if (!dragging && !audio.seeking && audio.readyState > 0)
      pos = Math.min(ms, audio.currentTime * 1000);
    frame = requestAnimationFrame(follow);
  }
  async function toggle() {
    if (!audio) return;
    if (playing) return audio.pause();
    failed = false;
    if (!open()) {
      failed = true;
      return;
    }
    if (pos >= ms) pos = 0;
    place();
    audio.defaultPlaybackRate = audio.playbackRate = speed;
    try {
      await audio.play();
    } catch (error) {
      // Paused before it started: not a failure.
      if (!(error instanceof DOMException && error.name === "AbortError"))
        failed = true;
    }
  }
  function seek(to: number) {
    pos = Math.max(0, Math.min(ms, to));
    place();
  }
  function changeSpeed() {
    speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!;
    if (audio) audio.defaultPlaybackRate = audio.playbackRate = speed;
  }
  function point(event: PointerEvent & { currentTarget: HTMLElement }) {
    const box = event.currentTarget.getBoundingClientRect();
    seek(
      ((event.clientX - box.left - INSET) /
        Math.max(1, box.width - INSET * 2)) *
        ms,
    );
  }
  function keydown(event: KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[
      event.key
    ];
    if (step) seek(pos + step * 1000);
    else if (event.key === "Home") seek(0);
    else if (event.key === "End") seek(ms);
    else if (event.key === " ") void toggle();
    else return;
    event.preventDefault();
    event.stopPropagation();
  }
  onDestroy(() => {
    cancelAnimationFrame(frame);
    audio?.pause();
    if (owned) URL.revokeObjectURL(owned);
  });
</script>

{#snippet play()}{#if look === "bubble"}<IconButton
      label={playing ? t("Pausar") : label}
      variant="default"
      size="icon"
      data-voice-play
      class="size-10 rounded-full max-md:size-11"
      onclick={() => void toggle()}
      ><Icon
        icon={playing ? "app-pause" : "play"}
        size={16}
        fill="currentColor"
      /></IconButton
    >{:else}<IconButton
      label={playing ? t("Pausar") : label}
      size="icon"
      data-voice-play
      class="text-muted-foreground hover:bg-secondary-hover hover:text-foreground max-md:after:absolute max-md:after:-inset-1.5 max-md:after:content-['']"
      onclick={() => void toggle()}
      ><Icon
        icon={playing ? "app-pause" : "play"}
        size={16}
        fill="currentColor"
      /></IconButton
    >{/if}{/snippet}
{#snippet scrub(className: string)}<div
    role="slider"
    tabindex="0"
    aria-label={t("Posição do áudio")}
    aria-valuemin={0}
    aria-valuemax={Math.round(ms / 100) / 10}
    aria-valuenow={Math.round(pos / 100) / 10}
    aria-valuetext={t("{at} de {total}", {
      at: voiceClock(pos),
      total: voiceClock(ms),
    })}
    data-voice-scrub
    bind:clientWidth={width}
    bind:clientHeight={height}
    class={cn(
      "min-w-0 cursor-pointer touch-pan-y rounded-lg focus-visible:outline-2 focus-visible:outline-ring",
      className,
    )}
    onkeydown={keydown}
    onpointerdown={(event) => {
      if (event.button) return;
      dragging = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      point(event);
    }}
    onpointermove={(event) => {
      if (dragging) point(event);
    }}
    onpointerup={() => (dragging = false)}
    onpointercancel={() => (dragging = false)}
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
      {#if playing || pos}<svg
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
          class={cn(
            "fill-foreground",
            look === "bubble" ? "stroke-secondary-hover" : "stroke-muted",
          )}
        />{/if}
    </svg>
  </div>{/snippet}

<audio
  bind:this={audio}
  data-message-audio
  preload="none"
  onloadedmetadata={() => {
    if (pos) place();
  }}
  onplay={() => {
    playing = true;
    onplay?.();
    follow();
  }}
  onpause={() => (playing = false)}
  onended={() => {
    playing = false;
    pos = 0;
  }}
  onerror={() => {
    if (address) failed = true;
  }}
></audio>
{#if look === "bubble"}<div
    class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2.5"
  >
    {@render play()}
    {@render scrub("h-10 focus-visible:-outline-offset-2 max-md:h-11")}
    <div
      class="col-start-2 flex h-5 items-center gap-1.5 text-xs text-foreground/75 tabular-nums"
    >
      <span class="shrink-0"
        ><span data-voice-time>{voiceClock(playing || pos ? pos : ms)}</span
        >{#if playing || pos}<span data-voice-total
            >{` / ${voiceClock(ms)}`}</span
          >{/if}</span
      >{#if unheard}<span
          role="img"
          aria-label={t("Não ouvida")}
          data-voice-unheard
          class="size-[7px] shrink-0 rounded-full bg-notice"
        ></span>{/if}{#if failed}<span role="alert" class="truncate"
          >{t("Não deu para ouvir.")}</span
        >{/if}
      <button
        type="button"
        data-voice-speed
        aria-label={t("Velocidade {speed}", { speed: times })}
        class="relative ml-auto h-5 min-w-10 shrink-0 cursor-pointer rounded-full border-0 bg-foreground/10 px-2 py-0 text-xs font-medium text-foreground tabular-nums after:absolute after:-inset-x-1 after:-top-1 after:-bottom-5 after:content-[''] focus-visible:outline-2 focus-visible:outline-ring"
        onclick={changeSpeed}>{times}</button
      >
    </div>
  </div>{:else}{@render play()}{@render scrub(
    "mx-1 h-8 flex-1 max-md:h-11",
  )}<span
    data-voice-time
    class="min-w-8 text-center text-sm text-muted-foreground tabular-nums"
    >{voiceClock(playing || pos ? pos : ms)}</span
  >{#if failed}<span role="alert" class="sr-only"
      >{t("Não deu para ouvir.")}</span
    >{/if}{/if}
