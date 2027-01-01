<script lang="ts">
  import type { ChatBridge } from "../../app/chatTypes";
  import {
    chartEmpty,
    chartIndexAt,
    chartLayout,
    tipBox,
    type ChartHover,
    type ChartKind,
    type SeriesChart,
  } from "./chartProjection";
  import SeriesBars from "./chart/SeriesBars.svelte";
  import SeriesLegend from "./chart/SeriesLegend.svelte";
  import SeriesPlot from "./chart/SeriesPlot.svelte";
  import SeriesTip from "./chart/SeriesTip.svelte";
  // LineChart, AreaChart and BarChart of docs/card-charts.md, drawn in SVG at the real width.
  let {
    chart,
    kind,
    vb,
  }: {
    chart: SeriesChart;
    kind: ChartKind;
    vb: Pick<ChatBridge, "t">;
  } = $props();
  let width = $state.raw(0);
  let hover = $state.raw<ChartHover | null>(null);
  const layout = $derived(chartLayout(chart, kind, width));
  const tip = $derived(tipBox(layout, hover, width));
  function move(event: PointerEvent & { currentTarget: SVGSVGElement }) {
    const box = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - box.left,
      y = event.clientY - box.top;
    const index = chartIndexAt(layout, x, y);
    hover = index === null ? null : { index, x, y };
  }
  const leave = () => {
    hover = null;
  };
</script>

<figure data-card-series-chart={kind} class="m-0 flex flex-col gap-2">
  {#if chart.title}<figcaption class="text-[0.8125rem] font-semibold">
      {chart.title}
    </figcaption>{/if}
  {#if chart.legend}<SeriesLegend series={chart.series} {kind} />{/if}
  <div bind:clientWidth={width} class="w-full">
    {#if chartEmpty(chart)}<p class="m-0 text-xs text-muted-foreground">
        {vb.t("Sem dados")}
      </p>{:else if width > 0}
      <svg
        role="img"
        aria-label={chart.title || vb.t("Gráfico")}
        {width}
        height={layout.height}
        viewBox={`0 0 ${width} ${layout.height}`}
        class="block overflow-visible font-sans tabular-nums"
        onpointermove={move}
        onpointerleave={leave}
      >
        {#if layout.plot}<SeriesPlot
            plot={layout.plot}
            {kind}
            stack={chart.stack}
            hover={hover?.index ?? null}
          />{:else if layout.hbar}<SeriesBars
            hbar={layout.hbar}
            {width}
            hover={hover?.index ?? null}
          />{/if}
        {#if tip}<SeriesTip {tip} />{/if}
      </svg>
    {/if}
  </div>
</figure>
