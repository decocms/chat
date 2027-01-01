<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import { cn } from "../../lib/studio/cn";
  import { keepBarFocus, pauseOnEscape } from "./barFocus.svelte";
  import { HIT } from "./look";
  import { createVoiceMeter } from "./meter.svelte";
  import type { VoiceBarProps } from "./types";
  import VoiceHold from "./VoiceHold.svelte";
  import VoiceLive from "./VoiceLive.svelte";
  import VoicePaused from "./VoicePaused.svelte";
  /** The composer while you record a voice message, over its row: the voice as it comes, then, paused, the recording to
   *  listen to. With the finger on the microphone it is the hold: let go to send, drag to cancel or to lock. */
  const props: VoiceBarProps = $props();
  const view = $derived(props.view);
  const t = $derived(props.t);
  let root = $state.raw<HTMLElement | null>(null);
  const meter = createVoiceMeter(() => props);
  keepBarFocus(
    () => props,
    () => root,
  );
  pauseOnEscape(() => props);
</script>

<div
  bind:this={root}
  role="group"
  tabindex="-1"
  aria-label={t("Gravação de voz")}
  data-voice-bar={view.held ? "hold" : view.phase}
  class="absolute inset-0 flex items-center gap-2 px-1.5 outline-none transition-opacity duration-150 starting:opacity-0 max-md:gap-3 max-md:px-3 motion-reduce:transition-none"
>
  {#if view.held}
    <VoiceHold {meter} drag={props.drag} {t} />
  {:else}
    <IconButton
      label={t("Descartar gravação")}
      size="icon"
      data-voice-discard
      class={cn(
        "text-destructive-text hover:bg-secondary-hover hover:text-destructive-text",
        HIT,
      )}
      disabled={props.sending}
      onclick={props.ondiscard}><Icon icon="trash-01" size={16} /></IconButton
    >
    {#if view.phase === "paused"}<VoicePaused
        recorder={props.recorder}
        {view}
        sending={props.sending}
        {t}
        locale={props.locale}
      />{:else}<VoiceLive
        {meter}
        recorder={props.recorder}
        recording={view.phase === "recording"}
        {t}
      />{/if}
    <IconButton
      label={t("Enviar mensagem de voz")}
      variant="default"
      size="icon"
      data-voice-send
      class={cn("rounded-full max-md:size-9", HIT)}
      disabled={view.phase === "opening" || props.sending}
      onclick={props.onsend}><Icon icon="arrow-up" size={16} /></IconButton
    >
  {/if}
</div>
