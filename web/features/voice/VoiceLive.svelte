<script lang="ts">
  import type { ChatBridge } from "../../app/chatTypes";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import { cn } from "../../lib/studio/cn";
  import { HIT } from "./look";
  import type { VoiceMeter } from "./meter.svelte";
  import type { VoiceRecorder } from "./recorder";
  import VoiceTimer from "./VoiceTimer.svelte";

  /** It records, or the microphone opens: the clock, the voice as it comes, and the pause. */
  let {
    meter,
    recorder,
    recording,
    t,
  }: {
    meter: VoiceMeter;
    recorder: VoiceRecorder;
    /** The microphone is open. */
    recording: boolean;
    t: ChatBridge["t"];
  } = $props();
  const pause = () => void recorder.pause();
</script>

<VoiceTimer time={meter.time} />
<div
  aria-hidden="true"
  data-voice-live
  bind:clientWidth={meter.width}
  bind:clientHeight={meter.height}
  class="h-8 min-w-0 flex-1 overflow-hidden"
>
  <canvas {@attach meter.canvas} class="block size-full text-foreground"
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
  disabled={!recording}
  onclick={pause}
  ><Icon icon="app-pause" size={16} fill="currentColor" /></IconButton
>
