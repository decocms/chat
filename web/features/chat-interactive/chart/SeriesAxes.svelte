<svelte:options namespace="svg" />

<script lang="ts">
  import type { ChartLayout } from "../chartProjection";

  /** The value lines with their numbers, and the labels under the plot. */
  let { plot }: { plot: NonNullable<ChartLayout["plot"]> } = $props();
</script>

{#each plot.ticks as t, i (i)}<line
    x1={plot.plot.x}
    x2={plot.plot.x + plot.plot.w}
    y1={t.y}
    y2={t.y}
    class={t.v === 0 ? "stroke-input" : "stroke-border"}
    stroke-width="1"
  /><text
    x={plot.plot.x - 8}
    y={t.y}
    text-anchor="end"
    dominant-baseline="middle"
    class="fill-muted-foreground text-[11px]">{t.label}</text
  >{/each}
{#each plot.xLabels as l, i (i)}<text
    x={l.x}
    y={plot.plot.y + plot.plot.h + 16}
    text-anchor={l.anchor}
    class="fill-muted-foreground text-[11px]">{l.text}</text
  >{/each}
