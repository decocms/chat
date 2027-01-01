<script lang="ts">
  import { roomAgentText } from "../agents/roomCopy";
  import TeamAgentLead from "./team/TeamAgentLead.svelte";
  import TeamAgentRow from "./team/TeamAgentRow.svelte";
  import type { TeamMark } from "./teamMarks";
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
  const title = () => roomAgentText(lang, "teamAgentsOf");
</script>

<div data-team-agents-card class="flex flex-col gap-1">
  <div class="flex items-baseline justify-between gap-2 px-1 pb-1">
    {#if sheet}<h2 class="m-0 truncate text-lg font-semibold">
        {title().replace("{person}", person)}<span
          class="ml-1.5 font-normal text-muted-foreground"
          >· {marks.length}</span
        >
      </h2>{:else}{@const [before, after] = title().split("{person}")}<span
        data-hover-title
        class="truncate text-muted-foreground"
        >{before}<span class="font-medium text-popover-foreground"
          >{person}</span
        >{after}</span
      ><span class="shrink-0 tabular-nums text-muted-foreground"
        >{marks.length}</span
      >{/if}
  </div>
  {#each marks as mark, at (mark.key)}{#if at}<TeamAgentRow
        {mark}
        {mine}
        {lang}
        {ago}
      />{:else}<TeamAgentLead lead={mark} {lang} {ago} />{/if}{/each}
</div>
