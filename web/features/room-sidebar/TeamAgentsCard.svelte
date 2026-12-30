<script lang="ts">
  import Progress from "../../lib/studio/Progress.svelte";
  import { cn } from "../../lib/studio/utils";
  import { usageMeters } from "../agents/model";
  import { roomAgentText } from "../agents/roomCopy";
  import AgentUsage from "../profile/AgentUsage.svelte";
  import { usageAccount } from "../profile/agentLive";
  import { profileText } from "../profile/copy";
  import TeamMarkTile from "./TeamMarkTile.svelte";
  import {
    MARK_DOT,
    markStatus,
    PROVIDER_NAME,
    type TeamMark,
  } from "./teamMarks";
  /**
   * "Agents de <Nome> · N" (Pamela, mock "B" v3): a person's agents, the most active first. The lead has the content of
   * its agent card (AgentCard) without "Fazendo agora": @name, client · machine, status, account · plan · model, the
   * plan usage with the pace tick and projection (AgentUsage), its context, and machine · seen. The others are compact,
   * with one line of 5h and Semana. Plan usage keeps AgentCard's rule: only your own agents report it.
   * A popover beside the chip on a computer (AgentMarks), a bottom sheet on a phone.
   */
  let {
    marks,
    person,
    mine,
    lang,
    ago,
    sheet = false,
  }: {
    /** In order: the lead first (byActivity). */
    marks: readonly TeamMark[];
    person: string;
    /** Your own agents: compact rows without usage say so. */
    mine: boolean;
    lang: "pt" | "en";
    ago: (ts: number) => string;
    /** The phone's sheet: a bigger title. */
    sheet?: boolean;
  } = $props();
  const text = (key: Parameters<typeof roomAgentText>[1]) =>
    roomAgentText(lang, key);
  const lead = $derived(marks[0]);
  const where = (mark: TeamMark) =>
    [PROVIDER_NAME[mark.provider], mark.machine].filter(Boolean).join(" · ");
  const seen = (mark: TeamMark) =>
    mark.live?.seen_at != null
      ? profileText(lang, "agentSeen", { when: ago(mark.live.seen_at) })
      : null;
  const hasUsage = (mark: TeamMark) =>
    !!usageMeters(
      mark.live?.usage ?? undefined,
      lang === "pt" ? "pt-BR" : "en",
    );
  const muted = "truncate text-[0.6875rem] text-muted-foreground";
</script>

{#snippet head(mark: TeamMark, ring?: string)}<div
    class="flex min-w-0 items-start gap-2.5"
  >
    <TeamMarkTile {mark} size="md" {ring} />
    <span class="grid min-w-0 flex-1">
      <span data-team-agent-name class="truncate text-sm font-medium"
        >{mark.name ? `@${mark.name}` : PROVIDER_NAME[mark.provider]}</span
      ><span class={muted}>{where(mark)}</span>
    </span>
    <span
      data-team-mark-status={mark.state}
      class="flex shrink-0 items-center gap-1.5 pt-0.5 text-xs"
      ><span
        aria-hidden="true"
        class={cn("size-1.5 rounded-full", MARK_DOT[mark.state])}
      ></span>{markStatus(mark, lang)}</span
    >
  </div>{/snippet}

<div data-team-agents-card class="flex flex-col gap-1">
  <div class="flex items-baseline justify-between gap-2 px-1 pb-1">
    {#if sheet}<h2 class="m-0 truncate text-lg font-semibold">
        {text("teamAgentsOf").replace("{person}", person)}<span
          class="ml-1.5 font-normal text-muted-foreground"
          >· {marks.length}</span
        >
      </h2>{:else}{@const [before, after] =
        text("teamAgentsOf").split("{person}")}<span
        data-hover-title
        class="truncate text-muted-foreground"
        >{before}<span class="font-medium text-popover-foreground"
          >{person}</span
        >{after}</span
      ><span class="shrink-0 tabular-nums text-muted-foreground"
        >{marks.length}</span
      >{/if}
  </div>
  {#if lead}{@const account = usageAccount(lead.live?.usage ?? null)}
    {@const plan = [
      account?.email,
      account?.plan,
      lead.model?.replace(/^Claude\s+/i, ""),
    ].filter(Boolean)}
    {@const foot = [lead.machine, seen(lead)].filter(Boolean)}
    <section
      data-team-agent-lead={lead.key}
      class="flex flex-col gap-2 rounded-lg bg-muted p-2.5"
    >
      {@render head(lead, "ring-muted")}
      {#if plan.length}<span
          data-agent-usage-account
          class={cn(muted, "pl-9.5")}>{plan.join(" · ")}</span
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
              aria-label={`${profileText(lang, "agentContext")} ${lead.context}%`}
              class="h-1 bg-background"
            />
          </div>{/if}
        {#if foot.length}<span data-agent-machine class={muted}
            >{foot.join(" · ")}</span
          >{/if}
      </div>
    </section>
  {/if}
  {#each marks.slice(1) as mark (mark.key)}{@const fallback = [
      mine ? text("teamNoUsage") : null,
      seen(mark),
    ].filter(Boolean)}
    <div
      data-team-agent={mark.key}
      class="flex flex-col gap-1.5 border-t border-border px-2.5 py-2"
    >
      {@render head(mark)}
      {#if hasUsage(mark)}<div class="pl-9.5">
          <AgentUsage
            usage={mark.live?.usage ?? null}
            {lang}
            client={PROVIDER_NAME[mark.provider]}
            machine={mark.machine}
            mini
          />
        </div>{:else if fallback.length}<span class={cn(muted, "pl-9.5")}
          >{fallback.join(" · ")}</span
        >{/if}
    </div>
  {/each}
</div>
