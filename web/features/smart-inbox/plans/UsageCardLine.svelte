<script lang="ts">
  import AgentLogo from "../../agents/AgentLogo.svelte";
  import PaceMeter from "../PaceMeter.svelte";
  import { paceTone, type UsageLine } from "../usage";
  import { paceLook, type UsageWords } from "./words";
  /** One plan's week on the doc's card: its bar, the percent and the pace. */
  let { line, words }: { line: UsageLine; words: UsageWords } = $props();
  const pace = $derived(line.pace);
</script>

<span
  data-smart-usage-line={line.key}
  data-pace={paceTone(pace)}
  class="flex flex-col gap-1.5"
  ><span class="flex items-center gap-2"
    ><AgentLogo kind={line.kind} size="sm" /><span
      class="w-24 shrink-0 truncate">{line.client}</span
    >{#if pace}<PaceMeter
        class="flex-1"
        value={pace.week}
        expected={pace.expected}
        label={words.week(pace.week)}
      /><span class="w-9 shrink-0 text-right tabular-nums">{pace.week}%</span
      >{:else}<span class="flex-1 text-xs text-muted-foreground"
        >{words.text("smartUsageNoData")}</span
      >{/if}</span
  >{#if pace}<span class={["ml-8", paceLook(line)]}
      >{words.pace(line, false)}</span
    >{/if}</span
>
