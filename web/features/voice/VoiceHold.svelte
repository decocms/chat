<script lang="ts">
  import type { ChatBridge } from "../../app/chatTypes";
  import Icon from "../../lib/studio/Icon.svelte";
  import { holdStyle } from "./holdStyle";
  import type { VoiceMeter } from "./meter.svelte";
  import type { VoiceBarProps } from "./types";
  import VoiceTimer from "./VoiceTimer.svelte";

  /** The finger holds the microphone: let go to send, drag to cancel or to lock. */
  let {
    meter,
    drag,
    t,
  }: {
    meter: VoiceMeter;
    drag: VoiceBarProps["drag"];
    t: ChatBridge["t"];
  } = $props();
</script>

<span class="pl-1"><VoiceTimer time={meter.time} /></span>
<span
  use:holdStyle={drag}
  class="mr-14 flex flex-1 translate-x-[calc(var(--hold-x)*0.6)] items-center justify-center gap-1 text-[15px] whitespace-nowrap text-muted-foreground opacity-(--hold-rest)"
  ><Icon icon="chevron-left" size={16} />{t("Deslize para cancelar")}</span
>
<span
  aria-hidden="true"
  data-voice-lock
  class="pointer-events-none absolute right-1 bottom-[76px] flex h-21 w-11 flex-col items-center justify-between rounded-full bg-popover pt-3 pb-2.5 text-muted-foreground shadow-edge-raised"
  ><Icon icon="lock-01" size={18} /><Icon icon="chevron-up" size={16} /></span
>
<span
  {@attach meter.ring}
  aria-hidden="true"
  use:holdStyle={drag}
  class="pointer-events-none absolute -right-1.5 -bottom-1 isolate grid size-16 translate-x-(--hold-x) translate-y-(--hold-y) place-items-center rounded-full bg-primary text-primary-foreground shadow-lg before:absolute before:inset-0 before:-z-10 before:scale-(--hold-level) before:rounded-full before:bg-primary before:opacity-20 before:content-[''] motion-reduce:before:scale-100"
  ><Icon icon="microphone-01" size={24} /></span
>
