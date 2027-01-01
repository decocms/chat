<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  import { usageMeters } from "../../agents/model";
  import { roomAgentText } from "../../agents/roomCopy";
  import AgentUsage from "../../profile/AgentUsage.svelte";
  import { lastSeen, MUTED, PROVIDER_NAME, type TeamMark } from "../teamMarks";
  import TeamAgentHead from "./TeamAgentHead.svelte";
  /** Another agent of the person, compact: one line of 5h and Semana, or why there is none. */
  let {
    mark,
    mine,
    lang,
    ago,
  }: {
    mark: TeamMark;
    /** Your own: without usage it says so. */
    mine: boolean;
    lang: "pt" | "en";
    ago: (ts: number) => string;
  } = $props();
  const hasUsage = () =>
    !!usageMeters(
      mark.live?.usage ?? undefined,
      lang === "pt" ? "pt-BR" : "en",
    );
  const fallback = () =>
    [mine && roomAgentText(lang, "teamNoUsage"), lastSeen(mark, lang, ago)]
      .filter(Boolean)
      .join(" · ");
</script>

<div
  data-team-agent={mark.key}
  class="flex flex-col gap-1.5 border-t border-border px-2.5 py-2"
>
  <TeamAgentHead {mark} {lang} />
  {#if hasUsage()}<div class="pl-9.5">
      <AgentUsage
        usage={mark.live?.usage ?? null}
        {lang}
        client={PROVIDER_NAME[mark.provider]}
        machine={mark.machine}
        mini
      />
    </div>{:else if fallback()}<span class={cn(MUTED, "pl-9.5")}
      >{fallback()}</span
    >{/if}
</div>
