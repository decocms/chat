<script lang="ts" module>
  import type { MicCleanup } from "../session";

  // The browser's own cleanups of the microphone.
  const CLEANUPS: [keyof MicCleanup, string][] = [
    ["noiseSuppression", "Redução de ruído do navegador"],
    ["echoCancellation", "Cancelamento de eco"],
    ["autoGainControl", "Ganho automático"],
  ];
</script>

<script lang="ts">
  import DropdownMenuCheckboxItem from "../../../lib/studio/DropdownMenuCheckboxItem.svelte";
  import { denoiseOn, micCleanup } from "../session";
  import type { Translate } from "../../../lib/translate";
  import type { CallSession } from "../session";
  import { callProblem } from "../stage/toasts.svelte";

  /** How my voice goes out: a test to hear it, and each cleanup with its switch. */
  let { call, t }: { call: CallSession; t: Translate } = $props();
  const hearing = $derived(call.hearingMe);
  const hearMe = () => call.toggleHearMe();
  const denoise = () => void call.toggleDenoise();
  const toggle = (key: keyof MicCleanup) => async () => {
    if (!(await call.toggleCleanup(key)))
      callProblem(t("Não deu para mudar o microfone."));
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
