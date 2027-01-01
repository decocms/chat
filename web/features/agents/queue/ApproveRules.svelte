<script lang="ts">
  import type { ApproveRule } from "../../../../shared/approveRules";
  import { roomAgentText, type RoomAgentCopyKey } from "../roomCopy";
  import type { AgentFormatting } from "../types";
  import ApproveRuleRow from "./ApproveRuleRow.svelte";
  import { ruleKey, type createRuleRemoval } from "./ruleRemoval.svelte";
  import type { QueueLanguage } from "./waiting";
  /** Your "Aprovar sempre" rules in this room (the room sends them to you alone). */
  let {
    rules,
    removal,
    vb,
    lang,
  }: {
    rules: ApproveRule[];
    removal: ReturnType<typeof createRuleRemoval>;
    vb: AgentFormatting;
    lang: QueueLanguage;
  } = $props();
  const text = (key: RoomAgentCopyKey) => roomAgentText(lang, key);
</script>

<section class="grid gap-1" aria-label={text("rulesTitle")} data-approve-rules>
  <h4 class="m-0 text-xs font-medium text-muted-foreground">
    {text("rulesTitle")}
  </h4>
  <p class="m-0 text-xs text-muted-foreground">
    {text("rulesHelp")}
  </p>
  {#each rules as rule (ruleKey(rule))}<ApproveRuleRow
      {rule}
      {vb}
      {lang}
      locked={removal.busy}
      onremove={removal.remove}
    />{/each}
  {#if removal.failed}<p role="alert" class="m-0 text-xs text-destructive-text">
      {text("ruleFailed")}
    </p>{/if}
</section>
