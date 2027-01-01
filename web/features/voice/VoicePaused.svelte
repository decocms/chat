<script lang="ts">
  import type { ChatBridge } from "../../app/chatTypes";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import { cn } from "../../lib/studio/cn";
  import { HIT } from "./look";
  import type { VoiceBarProps } from "./types";
  import VoicePlayer from "./VoicePlayer.svelte";

  /** Paused: the recording to listen to, and the microphone to go on. */
  let {
    recorder,
    view,
    sending,
    t,
    locale,
  }: Pick<VoiceBarProps, "recorder" | "view" | "sending" | "locale"> & {
    t: ChatBridge["t"];
  } = $props();
  const preview = () => recorder.preview();
  const resume = () => recorder.resume();
</script>

{#key view.take}<VoicePlayer
    source={preview}
    ms={recorder.ms()}
    wave={recorder.levels()}
    look="bar"
    label={t("Ouvir gravação")}
    text={t("Sem transcrição.")}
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
  onclick={resume}><Icon icon="microphone-01" size={16} /></IconButton
>
