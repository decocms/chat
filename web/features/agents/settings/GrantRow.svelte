<script lang="ts">
  import Checkbox from "../../../lib/studio/Checkbox.svelte";
  import type { AgentGrantsResult } from "../../../../shared/schemas";
  import { agentText } from "../copy";
  import type { AgentFormatting } from "../types";
  /** One connection: since when, its last use, and the check that picks it to go. */
  let {
    grant,
    vb,
    lang,
    picked,
    onpick,
  }: {
    grant: AgentGrantsResult["agents"][number];
    vb: AgentFormatting;
    lang: "pt" | "en";
    picked: boolean;
    onpick: (id: string, checked: boolean) => void;
  } = $props();
  const box = $props.id();
  const pick = (checked: boolean) => onpick(grant.id, checked);
</script>

<label
  for={box}
  class="flex min-h-14 cursor-pointer items-center gap-3 px-4 py-3 hover:bg-accent/40"
  ><Checkbox id={box} bind:checked={() => picked, pick} /><span
    class="flex min-w-0 flex-col gap-0.5"
    ><span>{agentText(lang, "connectedAt")} {vb.ago(grant.connected_at)}</span
    ><small class="text-xs text-muted-foreground"
      >{grant.used_at
        ? `${agentText(lang, "used")} ${vb.ago(grant.used_at)}`
        : agentText(
            lang,
            grant.used_at === null ? "neverUsed" : "unknownUse",
          )}</small
    ></span
  ></label
>
