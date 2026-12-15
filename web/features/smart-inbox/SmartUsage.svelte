<script lang="ts">
  // The plans' week in the smart Inbox (flag smart_inbox, approved mock v5, items 2 and 5). `full` is the modal's
  // "Uso e ritmo": one card per agent, with "N% da semana", the bar with the pace's mark, "Esperado hoje" and the reset,
  // and what is left at the week's end. Without it, the "Uso da semana" card at the top of the doc "Hoje": one line per
  // agent; a click opens the modal on Uso e ritmo (`onopen`). An agent with no reading says "sem dado".
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/utils";
  import { homeText } from "../home/copy";
  import AgentLogo from "../agents/AgentLogo.svelte";
  import PaceMeter from "./PaceMeter.svelte";
  import { paceTone, usageLines, type UsageLine } from "./usage";
  import type { RoomAgentSession } from "../agents/room";
  let {
    lines: given = [],
    owner,
    lang = "pt",
    full = false,
    onopen,
  }: {
    lines?: readonly UsageLine[];
    /** Read the lines from your agents here (the doc's card), in place of `lines`. */
    owner?: RoomAgentSession;
    lang?: "pt" | "en";
    full?: boolean;
    /** The card: opens "Seus agents" on Uso e ritmo. */
    onopen?: () => void;
  } = $props();
  const agents = $derived(owner?.state);
  const lines = $derived(
    $agents ? usageLines($agents.data?.mine ?? [], $agents.now) : given,
  );
  const text = (
    key: Parameters<typeof homeText>[1],
    vars?: Record<string, string | number>,
  ) => homeText(lang, key, vars);
  const locale = $derived(lang === "en" ? "en-US" : "pt-BR");
  const day = (at: number) =>
    new Date(at)
      .toLocaleDateString(locale, { weekday: "long" })
      .replace("-feira", "");
  const when = (at: number) =>
    `${day(at)}, ${
      lang === "en"
        ? new Date(at).toLocaleTimeString(locale, { hour: "numeric" })
        : `${new Date(at).getHours()}h`
    }`;
  // The week of the first line with a reading: the card's "Renova sábado".
  const renews = $derived(
    lines.find((line) => line.pace?.resetsAt)?.pace?.resetsAt ?? 0,
  );
  const paceText = (line: UsageLine, long: boolean) => {
    const pace = line.pace;
    if (!pace) return text("smartUsageNoData");
    const tone = paceTone(pace);
    if (tone === "none") return text("smartUsageEarly");
    if (tone === "tight" && pace.outAt)
      return text("smartUsagePaceOut", { day: day(pace.outAt) });
    return text(long ? "smartUsagePaceLong" : "smartUsagePace", {
      n: pace.left ?? 0,
    });
  };
  const CHIP =
    "w-fit rounded-md px-1.5 text-xs leading-5 font-medium tabular-nums";
  const chipTone = (line: UsageLine) =>
    paceTone(line.pace) === "ok"
      ? "bg-success text-success-foreground"
      : paceTone(line.pace) === "tight"
        ? "bg-destructive text-destructive-foreground"
        : "bg-muted text-muted-foreground";
</script>

<!-- Each agent's own logo (Claude, Codex…), as the agents' list draws it (AgentLogo). -->
{#snippet agentMark(line: UsageLine)}<AgentLogo
    kind={line.kind}
    size="sm"
  />{/snippet}

{#if full}<div data-smart-usage="full" class="flex flex-col gap-3">
    {#each lines as line (line.key)}<section
        data-smart-usage-line={line.key}
        data-pace={paceTone(line.pace)}
        class="flex flex-col gap-2 rounded-surface border border-border bg-card px-3 py-3"
      >
        <p class="m-0 flex items-center gap-2 text-sm">
          {@render agentMark(line)}<b class="font-medium">{line.client}</b><span
            class="min-w-0 flex-1 truncate text-muted-foreground"
            >@{line.name}</span
          ><span class="shrink-0 tabular-nums"
            >{line.pace
              ? text("smartUsageOfWeek", { n: line.pace.week })
              : text("smartUsageNoData")}</span
          >
        </p>
        {#if line.pace}<PaceMeter
            value={line.pace.week}
            expected={line.pace.expected}
            label={text("smartUsageOfWeek", { n: line.pace.week })}
          />
          <p class="m-0 text-xs text-muted-foreground">
            {#if line.pace.expected !== null}{text("smartUsageExpected", {
                n: line.pace.expected,
              })}{/if}
            {#if line.pace.resetsAt}{text("smartUsageRenewsAt", {
                when: when(line.pace.resetsAt),
              })}{/if}
          </p>{/if}
        {#if line.pace}<span class={cn(CHIP, chipTone(line))}
            >{paceText(line, true)}</span
          >{/if}
      </section>{:else}<p class="m-0 text-sm text-muted-foreground">
        {text("smartUsageNone")}
      </p>{/each}
  </div>{:else}<button
    type="button"
    data-smart-usage="card"
    class="flex w-full cursor-pointer flex-col gap-2.5 rounded-surface border border-border bg-card px-3 py-3 text-left font-sans text-sm text-foreground hover:bg-accent/40 focus-visible:outline-2 focus-visible:outline-ring"
    onclick={() => onopen?.()}
  >
    <span class="flex items-center gap-2"
      ><b class="flex-1 font-semibold">{text("smartUsageWeek")}</b
      >{#if renews}<span class="text-xs text-muted-foreground"
          >{text("smartUsageRenews", { day: day(renews) })}</span
        >{/if}<Icon
        icon="chevron-right"
        size={14}
        class="text-muted-foreground"
      /></span
    >
    {#each lines as line (line.key)}<span
        data-smart-usage-line={line.key}
        data-pace={paceTone(line.pace)}
        class="flex flex-col gap-1.5"
        ><span class="flex items-center gap-2"
          >{@render agentMark(line)}<span class="w-24 shrink-0 truncate"
            >{line.client}</span
          >{#if line.pace}<PaceMeter
              class="flex-1"
              value={line.pace.week}
              expected={line.pace.expected}
              label={text("smartUsageOfWeek", { n: line.pace.week })}
            /><span class="w-9 shrink-0 text-right tabular-nums"
              >{line.pace.week}%</span
            >{:else}<span class="flex-1 text-xs text-muted-foreground"
              >{text("smartUsageNoData")}</span
            >{/if}</span
        >{#if line.pace}<span class={cn(CHIP, "ml-8", chipTone(line))}
            >{paceText(line, false)}</span
          >{/if}</span
      >{:else}<span class="text-xs text-muted-foreground"
        >{text("smartUsageNone")}</span
      >{/each}
  </button>{/if}
