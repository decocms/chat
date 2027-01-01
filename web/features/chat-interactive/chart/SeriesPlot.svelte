<svelte:options namespace="svg" />

<script lang="ts">
  import {
    seriesFill,
    seriesStroke,
    type ChartKind,
    type ChartLayout,
  } from "../chartProjection";
  import SeriesAxes from "./SeriesAxes.svelte";
  import SeriesCursor from "./SeriesCursor.svelte";

  /** Lines, areas or vertical bars over a value axis, with the label under the pointer marked. */
  let {
    plot,
    kind,
    stack,
    hover,
  }: {
    plot: NonNullable<ChartLayout["plot"]>;
    kind: ChartKind;
    stack: boolean;
    /** The label under the pointer. */
    hover: number | null;
  } = $props();
</script>

<SeriesAxes {plot} />
{#if kind === "bar" && hover !== null}<rect
    x={plot.xOf(hover) - plot.band / 2}
    y={plot.plot.y}
    width={plot.band}
    height={plot.plot.h}
    rx="4"
    class="fill-muted"
  />{/if}
{#each plot.areas as a, i (i)}<path
    d={a.d}
    class={[seriesFill[a.slot], stack ? "opacity-20" : "opacity-10"]}
  />{/each}
{#each plot.bars as b, i (i)}<path d={b.d} class={seriesFill[b.slot]} />{/each}
{#each plot.lines as l, i (i)}<path
    d={l.d}
    fill="none"
    stroke-width="2"
    stroke-linejoin="round"
    stroke-linecap="round"
    class={seriesStroke[l.slot]}
  />{/each}
{#each plot.ends as e, i (i)}<circle
    cx={e.x}
    cy={e.y}
    r="4"
    stroke-width="2"
    class={[seriesFill[e.slot], "stroke-card"]}
  /><text
    x={e.x + 9}
    y={e.y}
    dominant-baseline="middle"
    class="fill-foreground text-[11.5px]">{e.text}</text
  >{/each}
{#if kind !== "bar" && hover !== null}<SeriesCursor {plot} at={hover} />{/if}
