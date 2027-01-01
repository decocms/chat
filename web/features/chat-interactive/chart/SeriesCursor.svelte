<svelte:options namespace="svg" />

<script lang="ts">
  import { seriesFill, type ChartLayout } from "../chartProjection";

  /** The line at the label under the pointer, with a dot on each series. */
  let { plot, at }: { plot: NonNullable<ChartLayout["plot"]>; at: number } =
    $props();
</script>

<line
  x1={Math.round(plot.xOf(at)) + 0.5}
  x2={Math.round(plot.xOf(at)) + 0.5}
  y1={plot.plot.y}
  y2={plot.plot.y + plot.plot.h}
  stroke-width="1"
  class="stroke-muted-foreground/50"
/>{#each plot.points(at) as p, i (i)}<circle
    cx={plot.xOf(at)}
    cy={p.y}
    r="4"
    stroke-width="2"
    class={[seriesFill[p.slot], "stroke-card"]}
  />{/each}
