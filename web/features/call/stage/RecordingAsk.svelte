<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import type { Translate } from "../../../lib/translate";

  /** A DM's call: record it? */
  let { t, onanswer }: { t: Translate; onanswer: (yes: boolean) => void } =
    $props();
  const accept = () => onanswer(true);
  const refuse = () => onanswer(false);
</script>

<span
  data-call-consent
  role="status"
  class="flex shrink-0 items-center gap-1.5 font-medium text-call-foreground"
  >{t(
    "Gravar esta call no Grain? Só grava se as duas pessoas aceitarem.",
  )}<Button size="sm" variant="secondary" data-call-consent-yes onclick={accept}
    >{t("Gravar")}</Button
  ><Button size="sm" variant="outline" data-call-consent-no onclick={refuse}
    >{t("Não gravar")}</Button
  ></span
>
