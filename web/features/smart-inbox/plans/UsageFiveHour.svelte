<script lang="ts">
  import PaceMeter from "../PaceMeter.svelte";
  import type { fiveHourLines } from "../usage";
  import type { UsageWords } from "./words";
  /** A plan's 5-hour window in "Uso e ritmo". */
  let {
    line,
    used,
    words,
  }: ReturnType<typeof fiveHourLines>[number] & { words: UsageWords } =
    $props();
</script>

<section
  data-smart-five={line.key}
  class="flex flex-col gap-2 rounded-surface border border-border bg-card px-3 py-3"
>
  <p class="m-0 flex items-center justify-between gap-2 text-sm">
    <b class="font-medium">{words.five(line.client)}</b><span
      class="tabular-nums">{words.fiveUsed(used.pct)}</span
    >
  </p>
  <PaceMeter value={used.pct} label={words.five(line.client)} />
  {#if used.resetsAt}<p class="m-0 text-xs text-muted-foreground">
      {words.fiveRenews(used.resetsAt)}
    </p>{/if}
</section>
