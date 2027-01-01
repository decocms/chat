<script lang="ts">
  import { chartValues, type ChartView } from "../chartProjection";

  /** The bars of a Chart: a row for each label, with a bar for each series and the values at its end. */
  let { view }: { view: ChartView } = $props();
</script>

{#each view.labels as label, index (index)}<div
    class="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] items-center gap-2 text-xs"
  >
    <span class="whitespace-pre-wrap break-words">{label}</span>
    <svg
      viewBox={`0 0 100 ${view.series.length * 8}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={view.hits[index].title}
      class={view.series.length > 2 ? "h-8 w-full" : "h-4 w-full"}
    >
      {#each view.series as series, seriesIndex (seriesIndex)}<rect
          x="0"
          y={seriesIndex * 8}
          width={series.bars[index]}
          height="6"
          rx="1"
          fill="currentColor"
          class={series.color}
          ><title
            >{label} · {series.name ? `${series.name}: ` : ""}{series.values[
              index
            ]}</title
          ></rect
        >{/each}
    </svg>
    <b class="tabular-nums">{chartValues(view, index)}</b>
  </div>{/each}
