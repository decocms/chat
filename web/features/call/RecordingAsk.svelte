<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import type { Stage } from "./stage.svelte";

  /** A DM's call: record it? */
  let { stage }: { stage: Stage } = $props();
  const t = $derived(stage.props.t);
  const answer = (yes: boolean) => () => {
    stage.props.send({ t: "call.consent", yes });
  };
</script>

<span
  data-call-consent
  role="status"
  class="flex shrink-0 items-center gap-1.5 font-medium text-call-foreground"
  >{t(
    "Gravar esta call no Grain? Só grava se as duas pessoas aceitarem.",
  )}<Button
    size="sm"
    variant="secondary"
    data-call-consent-yes
    onclick={answer(true)}>{t("Gravar")}</Button
  ><Button
    size="sm"
    variant="outline"
    data-call-consent-no
    onclick={answer(false)}>{t("Não gravar")}</Button
  ></span
>
