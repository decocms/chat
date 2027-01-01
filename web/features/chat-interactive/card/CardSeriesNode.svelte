<script lang="ts">
  import CardSeriesChart from "../CardSeriesChart.svelte";
  import type { CardNodeProps } from "./types";

  /** LineChart, AreaChart and BarChart are one chart with three ways to draw. */
  let {
    element,
    body,
  }:
    | CardNodeProps<"LineChart">
    | CardNodeProps<"AreaChart">
    | CardNodeProps<"BarChart"> = $props();
  const KINDS = {
    LineChart: "line",
    AreaChart: "area",
    BarChart: "bar",
  } as const;
</script>

<CardSeriesChart
  chart={element.props}
  kind={KINDS[element.type]}
  vb={body.vb}
/>
