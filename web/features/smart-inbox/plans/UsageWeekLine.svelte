<script lang="ts">
  import AgentLogo from "../../agents/AgentLogo.svelte";
  import PaceMeter from "../PaceMeter.svelte";
  import { paceTone, type UsageLine } from "../usage";
  import { paceLook, type UsageWords } from "./words";
  /** One plan's week in "Uso e ritmo": how much is used, the bar with the pace's mark, and what is left at its end. */
  let { line, words }: { line: UsageLine; words: UsageWords } = $props();
  const pace = $derived(line.pace);
</script>

<section
  data-smart-usage-line={line.key}
  data-pace={paceTone(pace)}
  class="flex flex-col gap-2 rounded-surface border border-border bg-card px-3 py-3"
>
  <p class="m-0 flex items-center gap-2 text-sm">
    <AgentLogo kind={line.kind} size="sm" /><b class="font-medium"
      >{line.client}</b
    ><span class="min-w-0 flex-1 truncate text-muted-foreground"
      >@{line.name}</span
    ><span class="shrink-0 tabular-nums"
      >{pace ? words.week(pace.week) : words.text("smartUsageNoData")}</span
    >
  </p>
  {#if pace}<PaceMeter
      value={pace.week}
      expected={pace.expected}
      label={words.week(pace.week)}
    />
    <p class="m-0 text-xs text-muted-foreground">
      {#if pace.expected !== null}{words.expected(pace.expected)}{/if}
      {#if pace.resetsAt}{words.renewsAt(pace.resetsAt)}{/if}
    </p>
    <span class={paceLook(line)}>{words.pace(line, true)}</span>{/if}
</section>
