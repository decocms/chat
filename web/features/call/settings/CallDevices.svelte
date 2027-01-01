<script lang="ts">
  import DropdownMenuLabel from "../../../lib/studio/DropdownMenuLabel.svelte";
  import DropdownMenuSeparator from "../../../lib/studio/DropdownMenuSeparator.svelte";
  import CallDeviceList from "./CallDeviceList.svelte";
  import CallMicLevel from "./CallMicLevel.svelte";
  import type { Translate } from "../../../lib/translate";
  import type { CallSession } from "../session";
  import { callProblem } from "../stage/toasts.svelte";
  import { microphoneText, speakerText } from "../words";

  /** The devices of this machine. The output list is only where the browser can choose one (setSinkId): Safari and
   *  Firefox play on the system's output. */
  let { call, t }: { call: CallSession; t: Translate } = $props();
  const list = $derived(call.devices);
  const devices = $derived($list);
  const chooseMic = async (id: string) => {
    if (!(await call.chooseMic(id)))
      callProblem(t("Não deu para trocar o microfone."));
  };
  const chooseSpeaker = async (id: string) => {
    if (!(await call.chooseSpeaker(id)))
      callProblem(t("Não deu para trocar a saída de som."));
  };
</script>

{#if devices.inputs.length}<DropdownMenuLabel
    class="text-xs text-muted-foreground">{t("Microfone")}</DropdownMenuLabel
  >
  <CallMicLevel {call} {t} />
  <CallDeviceList
    data-call-mics
    devices={devices.inputs}
    chosen={devices.mic}
    unnamed={microphoneText}
    onchoose={chooseMic}
    {t}
  />
  <DropdownMenuSeparator />{/if}
{#if devices.output && devices.outputs.length}<DropdownMenuLabel
    class="text-xs text-muted-foreground"
    >{t("Saída de áudio")}</DropdownMenuLabel
  >
  <CallDeviceList
    data-call-speakers
    devices={devices.outputs}
    chosen={devices.speaker}
    unnamed={speakerText}
    onchoose={chooseSpeaker}
    {t}
  />
  <DropdownMenuSeparator />{/if}
