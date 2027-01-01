<script lang="ts">
  import { cn } from "../../lib/studio/cn";
  import { usageMeters } from "../agents/model";
  import type { AgentLive } from "./agentLive";
  import AgentUsageBar from "./AgentUsageBar.svelte";
  import AgentUsageMeter from "./AgentUsageMeter.svelte";
  import { profileText, type ProfileLang } from "./copy";
  import { usageLook, type UsageTone } from "./usageLook";
  import { meterLabel } from "./usageWords";

  /** An agent's plan usage (5 hours, week) as its runner last reported it: your own agents only (`live.usage`). Each
   *  meter is a bar with the pace tick (how much of the window has passed) and, in full, the projection sentence.
   *  The agent card (`AgentCard`, `tone="holo"`) and Equipe's agents card (`TeamAgentsCard`, full or `mini`) use it. */
  let {
    usage,
    lang,
    client,
    machine,
    tone = "plain",
    mini = false,
  }: {
    usage: AgentLive["usage"];
    lang: ProfileLang;
    /** The client's name, for the title ("Claude"). */
    client: string;
    machine: string | null;
    tone?: UsageTone;
    /** One line: 5h and Semana side by side, no reset and no projection. */
    mini?: boolean;
  } = $props();
  const usageNow = $derived(
    usageMeters(usage ?? undefined, lang === "pt" ? "pt-BR" : "en"),
  );
  const look = $derived(usageLook(tone));
  const title = (ago: string) =>
    profileText(lang, "agentUsageTitle", {
      client,
      machine: machine ?? "",
      ago,
    });
</script>

{#if usageNow && mini}<div
    data-agent-usage
    data-agent-usage-mini
    data-agent-usage-stale={usageNow.stale ? "" : undefined}
    title={title(usageNow.age)}
    class={cn("grid grid-cols-2 gap-4", usageNow.stale && "opacity-60")}
  >
    {#each usageNow.meters as m (m.key)}<div
        data-agent-usage-meter={m.key}
        class="flex min-w-0 items-center gap-1.5 text-[0.6875rem]"
      >
        <span class="shrink-0 text-muted-foreground"
          >{meterLabel(lang, m.key)}</span
        >
        <AgentUsageBar meter={m} {lang} {tone} class="min-w-0 flex-1" />
        <span class={cn("shrink-0 tabular-nums", look.strong)}>{m.pct}%</span>
      </div>{/each}
  </div>{:else if usageNow}<section
    data-agent-usage-section
    aria-label={profileText(lang, "agentUsage")}
    class={cn("flex flex-col gap-1.5", look.box)}
  >
    <h3 class={cn("m-0 text-[0.6875rem] font-semibold", look.strong)}>
      {profileText(lang, "agentUsage")}
    </h3>
    <div
      data-agent-usage
      data-agent-usage-stale={usageNow.stale ? "" : undefined}
      title={title(usageNow.age)}
      class={cn("flex flex-col gap-1.5", usageNow.stale && "opacity-60")}
    >
      {#each usageNow.meters as m (m.key)}
        <AgentUsageMeter meter={m} {lang} {tone} />
      {/each}
    </div>
  </section>{/if}
