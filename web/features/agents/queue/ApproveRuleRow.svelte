<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import type { ApproveRule } from "../../../../shared/approveRules";
  import { ruleText } from "../../composer/asks";
  import { roomAgentText } from "../roomCopy";
  import type { AgentFormatting } from "../types";
  import { ruleKey, type RuleName } from "./ruleRemoval.svelte";
  import type { QueueLanguage } from "./waiting";
  /** An "Aprovar sempre" rule of yours: what it approves, how often it did, and × to take it out. */
  let {
    rule,
    vb,
    lang,
    locked,
    onremove,
  }: {
    rule: ApproveRule;
    vb: AgentFormatting;
    lang: QueueLanguage;
    /** A rule is on its way out. */
    locked: boolean;
    onremove: (rule: RuleName) => void;
  } = $props();
  const remove = () => onremove(rule);
</script>

<div
  data-approve-rule={ruleKey(rule)}
  class="flex items-center gap-2 rounded-lg px-2 py-1"
>
  <Icon icon="zap" size={14} class="shrink-0 text-muted-foreground" />
  <div class="min-w-0 flex-1">
    <span class="block truncate font-mono text-xs">{ruleText(rule, vb.t)}</span
    ><small class="block text-xs text-muted-foreground"
      >{rule.hits
        ? `${roomAgentText(lang, "ruleHits").replace("{n}", String(rule.hits))}${rule.last_at ? ` · ${vb.ago(rule.last_at)}` : ""}`
        : roomAgentText(lang, "ruleUnused")}</small
    >
  </div>
  <IconButton
    variant="ghost"
    size="icon-sm"
    label={roomAgentText(lang, "ruleRemove")}
    disabled={locked}
    onclick={remove}><Icon icon="x" /></IconButton
  >
</div>
