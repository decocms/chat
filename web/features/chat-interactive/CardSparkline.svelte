<script lang="ts">
  import { sparkPath } from "./chartProjection";
  // A small line without axes in the de-emphasis ink; the last point in the first series color.
  let {
    values,
    height = 26,
  }: { values: readonly (number | null)[]; height?: number } = $props();
  let width = $state(0);
  const spark = $derived(width > 0 ? sparkPath(values, width, height) : null);
</script>

<div bind:clientWidth={width} class="w-full">
  {#if spark}<svg
      aria-hidden="true"
      {width}
      {height}
      viewBox={`0 0 ${width} ${height}`}
      class="block overflow-visible"
      ><path
        d={spark.d}
        fill="none"
        stroke-width="1.5"
        stroke-linejoin="round"
        stroke-linecap="round"
        class="stroke-muted-foreground/60"
      /><circle
        cx={spark.last[0]}
        cy={spark.last[1]}
        r="3.5"
        stroke-width="1.5"
        class="fill-series-1 stroke-card"
      /></svg
    >{/if}
</div>
