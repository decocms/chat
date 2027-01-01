<script lang="ts">
  import type { ChartView } from "../chartProjection";

  /** The lines of a Chart, over an axis with three values. A pointer over a label says its values (`title`). */
  let { view, label }: { view: ChartView; label: string } = $props();
</script>

<div class="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
  <div
    data-card-chart-axis
    class="flex h-28 flex-col justify-between text-xs tabular-nums text-muted-foreground"
  >
    {#each view.axis as value, index (index)}<span>{value}</span>{/each}
  </div>
  <svg
    aria-label={label}
    role="img"
    viewBox="-4 -4 308 108"
    preserveAspectRatio="none"
    class="h-28 w-full overflow-visible"
  >
    {#each [0, 50, 100] as y (y)}<line
        x1="0"
        x2="300"
        y1={y}
        y2={y}
        stroke="currentColor"
        stroke-width="1"
        class="text-border"
      />{/each}
    {#each view.series as series, index (index)}<polyline
        points={series.points}
        fill="none"
        stroke="currentColor"
        stroke-width="2.5"
        vector-effect="non-scaling-stroke"
        stroke-linejoin="round"
        class={series.color}
      />{/each}
    {#each view.hits as hit, index (index)}<rect
        x={hit.x}
        y="0"
        width={hit.width}
        height="100"
        fill="transparent"><title>{hit.title}</title></rect
      >{/each}
  </svg>
</div>
<div class="flex justify-between gap-2 pl-8 text-xs text-muted-foreground">
  <span>{view.labels[0]}</span>{#if view.mid}<span>{view.mid}</span>{/if}<span
    >{view.labels.at(-1)}</span
  >
</div>
