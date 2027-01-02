<script lang="ts">
  import { phraseAt, voiceCaptions, voicePhrases } from "./captions";
  import { createPlayback } from "./playback.svelte";
  import { soloAudio } from "./solo";
  import type { VoicePlayerProps } from "./types";
  import VoicePlay from "./VoicePlay.svelte";
  import VoiceScrub from "./VoiceScrub.svelte";
  import VoiceTime from "./VoiceTime.svelte";
  import { voiceClock } from "./wave";
  /** Listens to one voice message: play, the waveform with its position, and the time. In a message ("bubble") it also
   *  has the speed; in the composer ("bar") it is the recording before you send it. The sound is not read until you
   *  play it: the length and the waveform came with the message. */
  const props: VoicePlayerProps = $props();
  soloAudio();
  const playback = createPlayback(() => props);
  const phrases = $derived(voicePhrases(props.text, props.words, props.ms));
  const captions = $derived(voiceCaptions(props.text, phrases, props.ms));
  // Not while it plays: the screen reader would speak over the voice.
  const said = $derived(
    playback.playing ? undefined : phraseAt(phrases, playback.pos),
  );
</script>

<audio
  {@attach playback.element}
  data-message-audio
  preload="none"
  onloadedmetadata={playback.onmetadata}
  onplay={playback.onplay}
  onpause={playback.onpause}
  onended={playback.onended}
  onerror={playback.onerror}
  ><track
    kind="captions"
    default
    label={props.t("Transcrição")}
    src={captions}
  /></audio
>
{#if props.look === "bubble"}<div
    class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2.5"
  >
    <VoicePlay {playback} look="bubble" label={props.label} t={props.t} />
    <VoiceScrub
      {playback}
      ms={props.ms}
      wave={props.wave}
      {said}
      t={props.t}
      headClass="stroke-secondary-hover"
      class="h-10 focus-visible:-outline-offset-2 max-md:h-11"
    />
    <VoiceTime
      {playback}
      ms={props.ms}
      locale={props.locale ?? "pt-BR"}
      unheard={props.unheard}
      t={props.t}
    />
  </div>
  {@render props.under?.(playback)}{:else}<VoicePlay
    {playback}
    look="bar"
    label={props.label}
    t={props.t}
  /><VoiceScrub
    {playback}
    ms={props.ms}
    wave={props.wave}
    t={props.t}
    headClass="stroke-muted"
    class="mx-1 h-8 flex-1 max-md:h-11"
  /><span
    data-voice-time
    class="min-w-8 text-center text-sm text-muted-foreground tabular-nums"
    >{voiceClock(playback.started ? playback.pos : props.ms)}</span
  >{#if playback.failed}<span role="alert" class="sr-only"
      >{props.t("Não deu para ouvir.")}</span
    >{/if}{/if}
