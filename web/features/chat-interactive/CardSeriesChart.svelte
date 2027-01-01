<script lang="ts">
  import type { ChatBridge } from "../../app/chatTypes";
  import {
    hbarLayout,
    plotLayout,
    seriesFill,
    seriesStroke,
    textWidth,
    type ChartKind,
    type SeriesChart,
  } from "./chartProjection";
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
  let width = $state(0),
    hover = $state<number | null>(null),
    px = $state(0),
    py = $state(0);
  const empty = $derived(
    !chart.labels.length ||
      chart.series.every((s) => s.values.every((v) => v === null)),
  );
  const plot = $derived(
    !chart.horizontal && width > 0 && !empty
      ? plotLayout(chart, kind, width)
      : null,
  );
  const hbar = $derived(
    chart.horizontal && width > 0 && !empty ? hbarLayout(chart, width) : null,
  );
  const height = $derived(plot?.height ?? hbar?.height ?? 0);
  function move(event: PointerEvent) {
    const r = (event.currentTarget as SVGSVGElement).getBoundingClientRect();
    px = event.clientX - r.left;
    py = event.clientY - r.top;
    if (plot)
      hover =
        px >= plot.plot.x - 8 && px <= plot.plot.x + plot.plot.w + 8
          ? plot.at(px)
          : null;
    else if (hbar && hbar.rows.length)
      hover = Math.min(
        hbar.rows.length - 1,
        Math.max(0, Math.floor(py / hbar.rows[0].h)),
      );
  }
  // The hover card: every series at that x, inside the SVG (no inline style).
  const tip = $derived.by(() => {
    if (hover === null) return null;
    const t = (plot ?? hbar)?.tip(hover);
    if (!t) return null;
    const lw = Math.max(...t.rows.map((r) => textWidth(r.label, 12))),
      vw = Math.max(...t.rows.map((r) => textWidth(r.value, 12) * 1.05));
    const w = Math.max(16 + lw + 16 + vw, textWidth(t.head, 12) * 1.05) + 20,
      h = 32 + t.rows.length * 18 + 4;
    let x = px + 14;
    if (x + w > width) x = Math.max(0, px - 14 - w);
    const y = Math.max(0, Math.min(py - h / 2, height - h));
    return { ...t, x, y, w, h };
  });
</script>

<figure data-card-series-chart={kind} class="m-0 flex flex-col gap-2">
  {#if chart.title}<figcaption class="text-[0.8125rem] font-semibold">
      {chart.title}
    </figcaption>{/if}
  {#if chart.legend}<div
      data-card-chart-legend
      class="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground"
    >
      {#each chart.series as s, i (i)}<span
          class="inline-flex items-center gap-1.5"
          ><svg viewBox="0 0 12 12" aria-hidden="true" class="size-3"
            >{#if kind === "bar"}<rect
                x="1"
                y="1"
                width="10"
                height="10"
                rx="3"
                class={seriesFill[s.slot]}
              />{:else}<rect
                x="0"
                y="4.5"
                width="12"
                height="3"
                rx="1.5"
                class={seriesFill[s.slot]}
              />{/if}</svg
          >{s.label}</span
        >{/each}
    </div>{/if}
  <div bind:clientWidth={width} class="w-full">
    {#if empty}<p class="m-0 text-xs text-muted-foreground">
        {vb.t("Sem dados")}
      </p>{:else if width > 0}
      <svg
        role="img"
        aria-label={chart.title || vb.t("Gráfico")}
        {width}
        {height}
        viewBox={`0 0 ${width} ${height}`}
        class="block overflow-visible font-sans tabular-nums"
        onpointermove={move}
        onpointerleave={() => (hover = null)}
      >
        {#if plot}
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
              class={[
                seriesFill[a.slot],
                chart.stack ? "opacity-20" : "opacity-10",
              ]}
            />{/each}
          {#each plot.bars as b, i (i)}<path
              d={b.d}
              class={seriesFill[b.slot]}
            />{/each}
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
          {#if kind !== "bar" && hover !== null}<line
              x1={Math.round(plot.xOf(hover)) + 0.5}
              x2={Math.round(plot.xOf(hover)) + 0.5}
              y1={plot.plot.y}
              y2={plot.plot.y + plot.plot.h}
              stroke-width="1"
              class="stroke-muted-foreground/50"
            />{#each plot.points(hover) as p, i (i)}<circle
                cx={plot.xOf(hover)}
                cy={p.y}
                r="4"
                stroke-width="2"
                class={[seriesFill[p.slot], "stroke-card"]}
              />{/each}{/if}
        {:else if hbar}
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
              class="fill-foreground text-xs"
              ><title>{r.full}</title>{r.label}</text
            >
            {#each r.bars as b, k (k)}<path
                d={b.d}
                class={seriesFill[b.slot]}
              />{/each}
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
        {/if}
        {#if tip}<g data-card-chart-tip class="pointer-events-none">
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
          </g>{/if}
      </svg>
    {/if}
  </div>
</figure>
