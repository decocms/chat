<svelte:options namespace="svg" />

<script lang="ts">
  import { seriesFill, type ChartLayout } from "../chartProjection";

  /** Horizontal bars: a label column, bars from it, the value at the tip. */
  let {
    hbar,
    width,
    hover,
  }: {
    hbar: NonNullable<ChartLayout["hbar"]>;
    width: number;
    /** The row under the pointer. */
    hover: number | null;
  } = $props();
</script>

{#each hbar.rows as r, i (i)}
  {#if hover === i}<rect
      x="0"
      y={r.y}
      {width}
      height={r.h}
      rx="4"
      class="fill-muted"
    />{/if}
  <text
    x="2"
    y={r.y + r.h / 2}
    dominant-baseline="middle"
    class="fill-foreground text-xs"><title>{r.full}</title>{r.label}</text
  >
  {#each r.bars as b, k (k)}<path d={b.d} class={seriesFill[b.slot]} />{/each}
  {#each r.values as v, k (k)}<text
      x={v.x}
      y={v.y}
      dominant-baseline="middle"
      class="fill-muted-foreground text-[11.5px]">{v.text}</text
    >{/each}
{/each}
<line
  x1={Math.round(hbar.x0) + 0.5}
  x2={Math.round(hbar.x0) + 0.5}
  y1="0"
  y2={hbar.height}
  stroke-width="1"
  class="stroke-input"
/>
