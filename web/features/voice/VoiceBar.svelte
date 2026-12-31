<script lang="ts">
  import { onMount } from "svelte";
  import { prefersReducedMotion } from "svelte/motion";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import { cn } from "../../lib/studio/utils";
  import { holdLevel, holdStyle } from "./holdStyle";
  import { drawLive } from "./liveWave";
  import type { VoiceRecorder, VoiceView } from "./recorder";
  import VoicePlayer from "./VoicePlayer.svelte";
  import { voiceClock } from "./wave";
  /** The composer while you record a voice message, over its row: the voice as it comes, then, paused, the recording to
   *  listen to. With the finger on the microphone it is the hold: let go to send, drag to cancel or to lock. */
  let {
    recorder,
    view,
    drag,
    sending,
    onsend,
    ondiscard,
    t,
    locale,
  }: {
    recorder: VoiceRecorder;
    view: VoiceView;
    /** Where the finger that holds is, from where it started. */
    drag: { x: number; y: number };
    sending: boolean;
    onsend: () => void;
    ondiscard: () => void;
    t: (text: string, vars?: Record<string, string | number>) => string;
    locale?: string;
  } = $props();
  let root = $state<HTMLElement | null>(null),
    canvas = $state<HTMLCanvasElement | null>(null),
    ring = $state<HTMLElement | null>(null),
    width = $state(0),
    height = $state(0),
    time = $state("0:00");
  const paint = (ms: number) => {
    if (canvas)
      drawLive(
        canvas,
        recorder.wave(),
        ms,
        { width, height },
        prefersReducedMotion.current,
      );
  };
  // The clock and the wave follow the recording, frame by frame (60 a second are enough); with reduced motion, twice a
  // second. Only the canvas and the ring change at each frame: the component does not. Nothing runs when it does not record.
  $effect(() => {
    if (view.phase !== "recording") return;
    let frame = 0,
      last = -1000;
    const draw = (at: number) => {
      frame = requestAnimationFrame(draw);
      if (at - last < (prefersReducedMotion.current ? 500 : 10)) return;
      last = at;
      recorder.hear();
      const ms = recorder.ms();
      time = voiceClock(ms);
      paint(ms);
      if (ring) holdLevel(ring, recorder.wave().voice());
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  });
  // While the microphone opens: the line that waits for the voice.
  $effect(() => {
    if (view.phase === "opening") paint(0);
  });
  const HIT =
    "max-md:after:absolute max-md:after:-inset-1.5 max-md:after:content-['']";
  // The row under the bar goes, and the focus with it: it goes to the bar's main action. Not while a finger holds.
  function focus(action: string) {
    // On a touch screen the focus on a button shows its name over it: there it goes to the bar.
    if (window.matchMedia("(pointer: coarse)").matches)
      return root?.focus({ preventScroll: true });
    root
      ?.querySelector<HTMLElement>(`[data-voice-${action}]`)
      ?.focus({ preventScroll: true });
  }
  let phase: VoiceView["phase"] | undefined;
  $effect(() => {
    const next = view.phase,
      held = view.held;
    if (held || next === phase) return;
    const first = phase === undefined || phase === "opening";
    phase = next;
    if (next === "paused") focus("play");
    else if (next === "recording") focus(first ? "send" : "pause");
  });
  onMount(() => {
    // Esc pauses, and it is only the recording's: a dialog under it stays open.
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || view.phase !== "recording") return;
      event.preventDefault();
      event.stopPropagation();
      void recorder.pause();
    };
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  });
</script>

{#snippet timer()}<span
    role="timer"
    data-voice-clock
    class="flex shrink-0 items-center gap-1.5 text-sm text-muted-foreground tabular-nums max-md:text-[15px]"
    ><span
      class="size-2 animate-pulse rounded-full bg-destructive motion-reduce:animate-none"
    ></span>{time}</span
  >{/snippet}
<div
  bind:this={root}
  role="group"
  tabindex="-1"
  aria-label={t("Gravação de voz")}
  data-voice-bar={view.held ? "hold" : view.phase}
  class="absolute inset-0 flex items-center gap-2 px-1.5 outline-none transition-opacity duration-150 starting:opacity-0 max-md:gap-3 max-md:px-3 motion-reduce:transition-none"
>
  {#if view.held}
    <span class="pl-1">{@render timer()}</span>
    <span
      use:holdStyle={drag}
      class="mr-14 flex flex-1 translate-x-[calc(var(--hold-x)*0.6)] items-center justify-center gap-1 text-[15px] whitespace-nowrap text-muted-foreground opacity-(--hold-rest)"
      ><Icon icon="chevron-left" size={16} />{t("Deslize para cancelar")}</span
    >
    <span
      aria-hidden="true"
      data-voice-lock
      class="pointer-events-none absolute right-1 bottom-[76px] flex h-21 w-11 flex-col items-center justify-between rounded-full bg-popover pt-3 pb-2.5 text-muted-foreground shadow-edge-raised"
      ><Icon icon="lock-01" size={18} /><Icon
        icon="chevron-up"
        size={16}
      /></span
    >
    <span
      bind:this={ring}
      aria-hidden="true"
      use:holdStyle={drag}
      class="pointer-events-none absolute -right-1.5 -bottom-1 isolate grid size-16 translate-x-(--hold-x) translate-y-(--hold-y) place-items-center rounded-full bg-primary text-primary-foreground shadow-lg before:absolute before:inset-0 before:-z-10 before:scale-(--hold-level) before:rounded-full before:bg-primary before:opacity-20 before:content-[''] motion-reduce:before:scale-100"
      ><Icon icon="microphone-01" size={24} /></span
    >
  {:else}
    <IconButton
      label={t("Descartar gravação")}
      size="icon"
      data-voice-discard
      class={cn(
        "text-destructive-text hover:bg-secondary-hover hover:text-destructive-text",
        HIT,
      )}
      disabled={sending}
      onclick={ondiscard}><Icon icon="trash-01" size={16} /></IconButton
    >
    {#if view.phase === "paused"}
      {#key view.take}<VoicePlayer
          source={() => recorder.preview()}
          ms={recorder.ms()}
          wave={recorder.levels()}
          look="bar"
          label={t("Ouvir gravação")}
          {t}
          {locale}
        />{/key}
      <IconButton
        label={t("Continuar gravando")}
        size="icon"
        data-voice-resume
        class={cn(
          "text-destructive-text hover:bg-secondary-hover hover:text-destructive-text",
          HIT,
        )}
        disabled={!view.resumable || sending}
        onclick={() => recorder.resume()}
        ><Icon icon="microphone-01" size={16} /></IconButton
      >
    {:else}
      {@render timer()}
      <div
        aria-hidden="true"
        data-voice-live
        bind:clientWidth={width}
        bind:clientHeight={height}
        class="h-8 min-w-0 flex-1 overflow-hidden"
      >
        <canvas bind:this={canvas} class="block size-full text-foreground"
        ></canvas>
      </div>
      <IconButton
        label={t("Pausar gravação")}
        size="icon"
        data-voice-pause
        class={cn(
          "text-muted-foreground hover:bg-secondary-hover hover:text-foreground",
          HIT,
        )}
        disabled={view.phase !== "recording"}
        onclick={() => void recorder.pause()}
        ><Icon icon="app-pause" size={16} fill="currentColor" /></IconButton
      >
    {/if}
    <IconButton
      label={t("Enviar mensagem de voz")}
      variant="default"
      size="icon"
      data-voice-send
      class={cn("rounded-full max-md:size-9", HIT)}
      disabled={view.phase === "opening" || sending}
      onclick={onsend}><Icon icon="arrow-up" size={16} /></IconButton
    >
  {/if}
</div>
