<script lang="ts">
  import {
    seriesFill,
    type ChartKind,
    type SeriesChart,
  } from "../chartProjection";

  /** The series' names over a chart, each with its color: a square for bars, a dash for lines. */
  let { series, kind }: { series: SeriesChart["series"]; kind: ChartKind } =
    $props();
</script>

<div
  data-card-chart-legend
  class="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground"
>
  {#each series as s, i (i)}<span class="inline-flex items-center gap-1.5"
      ><svg viewBox="0 0 12 12" aria-hidden="true" class="size-3"
        >{#if kind === "bar"}<rect
            x="1"
            y="1"
            width="10"
            height="10"
            rx="3"
            class={seriesFill[s.slot]}
          />{:else}<rect
            x="0"
            y="4.5"
            width="12"
            height="3"
            rx="1.5"
            class={seriesFill[s.slot]}
          />{/if}</svg
      >{s.label}</span
    >{/each}
</div>
