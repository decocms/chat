<svelte:options namespace="svg" />

<script lang="ts">
  import { seriesFill, type ChartTipBox } from "../chartProjection";

  /** The hover card of a chart: the label, then each series and its value. */
  let { tip }: { tip: ChartTipBox } = $props();
</script>

<g data-card-chart-tip class="pointer-events-none">
  <rect
    x={tip.x}
    y={tip.y}
    width={tip.w}
    height={tip.h}
    rx="8"
    stroke-width="1"
    class="fill-popover stroke-border drop-shadow-md"
  />
  <text
    x={tip.x + 10}
    y={tip.y + 18}
    class="fill-foreground text-xs font-semibold">{tip.head}</text
  >
  {#each tip.rows as r, k (k)}<rect
      x={tip.x + 11}
      y={tip.y + 32 + k * 18}
      width="8"
      height="8"
      rx="2"
      class={seriesFill[r.slot]}
    /><text
      x={tip.x + 26}
      y={tip.y + 40 + k * 18}
      class="fill-muted-foreground text-xs">{r.label}</text
    ><text
      x={tip.x + tip.w - 10}
      y={tip.y + 40 + k * 18}
      text-anchor="end"
      class="fill-foreground text-xs font-semibold">{r.value}</text
    >{/each}
</g>
