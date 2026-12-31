<script lang="ts">
  import DropdownMenuCheckboxItem from "../../lib/studio/DropdownMenuCheckboxItem.svelte";
  import { denoiseOn, micCleanup, type MicCleanup } from "./session";
  import type { Stage } from "./stage.svelte";

  /** How my voice goes out: a test to hear it, and each cleanup with its switch. */
  let { stage }: { stage: Stage } = $props();
  const call = $derived(stage.props.call);
  const t = $derived(stage.props.t);
  const hearing = $derived(call.hearingMe);
  // The browser's own cleanups of the microphone.
  const CLEANUPS: [keyof MicCleanup, string][] = [
    ["noiseSuppression", "Redução de ruído do navegador"],
    ["echoCancellation", "Cancelamento de eco"],
    ["autoGainControl", "Ganho automático"],
  ];
  const hearMe = () => call.toggleHearMe();
  const denoise = () => void call.toggleDenoise();
  const toggle = (key: keyof MicCleanup) => async () => {
    if (!(await call.toggleCleanup(key)))
      stage.problem(t("Não deu para mudar o microfone."));
  };
</script>

<!-- A sound test: my voice as the others get it, to hear the cleanups below at work. -->
<DropdownMenuCheckboxItem
  data-call-hear-me
  checked={$hearing}
  onCheckedChange={hearMe}>{t("Ouvir meu microfone")}</DropdownMenuCheckboxItem
>
{#each CLEANUPS as [key, label] (key)}<DropdownMenuCheckboxItem
    data-call-cleanup={key}
    checked={$micCleanup[key]}
    onCheckedChange={toggle(key)}>{t(label)}</DropdownMenuCheckboxItem
  >{/each}
<DropdownMenuCheckboxItem
  data-call-denoise
  checked={$denoiseOn}
  onCheckedChange={denoise}>{t("Supressão de ruído")}</DropdownMenuCheckboxItem
>
