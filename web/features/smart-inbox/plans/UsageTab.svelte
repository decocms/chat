<script lang="ts">
  import { fiveHourLines, type UsageLine } from "../usage";
  import UsageFiveHour from "./UsageFiveHour.svelte";
  import UsageWeekLine from "./UsageWeekLine.svelte";
  import { usageWords, type UsageLang } from "./words";
  /** "Uso e ritmo" of "Seus agents" (approved mock v5, items 2 and 5): the week of each plan, one card per agent, then
   *  the 5-hour windows. An agent with no reading says "sem dado". */
  let { lines, lang }: { lines: readonly UsageLine[]; lang: UsageLang } =
    $props();
  const words = $derived(usageWords(lang));
  const five = $derived(fiveHourLines(lines));
</script>

<div data-smart-usage="full" class="flex flex-col gap-3">
  {#each lines as line (line.key)}<UsageWeekLine {line} {words} />{:else}<p
      class="m-0 text-sm text-muted-foreground"
    >
      {words.text("smartUsageNone")}
    </p>{/each}
</div>
{#each five as { line, used } (line.key)}<UsageFiveHour
    {line}
    {used}
    {words}
  />{/each}
