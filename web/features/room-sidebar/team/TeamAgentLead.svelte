<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  import Progress from "../../../lib/studio/Progress.svelte";
  import AgentUsage from "../../profile/AgentUsage.svelte";
  import { profileText } from "../../profile/copy";
  import {
    agentPlan,
    lastSeen,
    MUTED,
    PROVIDER_NAME,
    type TeamMark,
  } from "../teamMarks";
  import TeamAgentHead from "./TeamAgentHead.svelte";
  /** The most active agent, in full: its account, its plan's usage, its context, its machine. */
  let {
    lead,
    lang,
    ago,
  }: {
    lead: TeamMark;
    lang: "pt" | "en";
    ago: (ts: number) => string;
  } = $props();
  const plan = $derived(agentPlan(lead));
  const foot = () =>
    [lead.machine, lastSeen(lead, lang, ago)].filter(Boolean).join(" · ");
  const contextLabel = () =>
    `${profileText(lang, "agentContext")} ${lead.context}%`;
</script>

<section
  data-team-agent-lead={lead.key}
  class="flex flex-col gap-2 rounded-lg bg-muted p-2.5"
>
  <TeamAgentHead mark={lead} ring="ring-muted" {lang} />
  {#if plan}<span data-agent-usage-account class={cn(MUTED, "pl-9.5")}
      >{plan}</span
    >{/if}
  <div class="flex flex-col gap-2.5 pl-9.5">
    <AgentUsage
      usage={lead.live?.usage ?? null}
      {lang}
      client={PROVIDER_NAME[lead.provider]}
      machine={lead.machine}
    />
    {#if lead.context !== null}<div
        data-agent-context
        class="flex flex-col gap-1"
      >
        <span class="flex justify-between gap-2 text-[0.6875rem]"
          ><span class="text-muted-foreground"
            >{profileText(lang, "agentContext")}</span
          ><span class="tabular-nums">{lead.context}%</span></span
        >
        <Progress
          value={lead.context}
          aria-label={contextLabel()}
          class="h-1 bg-background"
        />
      </div>{/if}
    {#if foot()}<span data-agent-machine class={MUTED}>{foot()}</span>{/if}
  </div>
</section>
