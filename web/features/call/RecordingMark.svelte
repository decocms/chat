<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import Tooltip from "../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../lib/studio/TooltipTrigger.svelte";
  import RecordingAsk from "./RecordingAsk.svelte";
  import type { Stage } from "./stage.svelte";

  /** What the call's recording is (recording.svelte.ts): on, asked for, refused, or missing. */
  let { stage }: { stage: Stage } = $props();
  const t = $derived(stage.props.t);
</script>

{#if stage.recording === "recording"}<Tooltip>
    <TooltipTrigger>
      {#snippet child({ props })}<span
          {...props}
          data-call-recording
          role="status"
          class="flex shrink-0 items-center gap-1.5 rounded-full bg-call-chip px-2 py-1 font-medium text-call-foreground"
          ><span class="size-2 rounded-full bg-destructive"></span>{t(
            "Gravando",
          )}</span
        >{/snippet}
    </TooltipTrigger>
    <TooltipContent side="bottom"
      >{t("Gravando: esta call vai para o Grain")}</TooltipContent
    >
  </Tooltip>{:else if stage.recording === "ask"}<RecordingAsk
    {stage}
  />{:else if stage.recording === "declined"}<span
    data-call-consent-declined
    class="shrink-0 rounded-full bg-call-chip px-2 py-1 font-medium text-call-foreground"
    >{t("Esta call não vai ser gravada")}</span
  >{:else if stage.recording === "waiting"}<span
    data-call-consent-waiting
    class="shrink-0 rounded-full bg-call-chip px-2 py-1 font-medium text-call-foreground"
    >{t("Gravação: esperando a outra pessoa aceitar")}</span
  >{:else if stage.recording === "off"}<span
    data-call-norecord
    class="shrink-0 rounded-full bg-call-chip px-2 py-1 font-medium text-call-foreground"
    >{t("Esta call não vai ser gravada")}</span
  >{:else if stage.recording === "missing"}<span
    data-call-unrecorded
    role="alert"
    class="flex shrink-0 items-center gap-1.5 rounded-full bg-warning px-2 py-1 font-medium text-warning-foreground"
    ><Icon icon="alert-triangle" size={12} />{t(
      "Esta call não está sendo gravada",
    )}</span
  >{/if}
