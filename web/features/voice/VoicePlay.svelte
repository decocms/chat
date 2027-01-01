<script lang="ts">
  import type { ChatBridge } from "../../app/chatTypes";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import type { Playback } from "./playback.svelte";
  import type { VoicePlayerProps } from "./types";

  /** Play and pause: filled in a message, quiet in the composer's bar. */
  let {
    playback,
    look,
    label,
    t,
  }: {
    playback: Playback;
    look: VoicePlayerProps["look"];
    label: string;
    t: ChatBridge["t"];
  } = $props();
</script>

<IconButton
  label={playback.playing ? t("Pausar") : label}
  variant={look === "bubble" ? "default" : undefined}
  size="icon"
  data-voice-play
  class={look === "bubble"
    ? "size-10 rounded-full max-md:size-11"
    : "text-muted-foreground hover:bg-secondary-hover hover:text-foreground max-md:after:absolute max-md:after:-inset-1.5 max-md:after:content-['']"}
  onclick={playback.toggle}
  ><Icon
    icon={playback.playing ? "app-pause" : "play"}
    size={16}
    fill="currentColor"
  /></IconButton
>
