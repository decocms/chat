/** Presentation math only; wire validation/limits remain in shared/card. */
import type { CardEl } from "../../../shared/card";
import {
  chartAxisFormat,
  chartFormat,
  chartTicks,
} from "../../../shared/chartFormat";
const chartColors = [
  "text-chart-1",
  "text-chart-2",
  "text-chart-3",
  "text-chart-4",
] as const;
const chartNumber = (value: number) =>
  Math.abs(value) >= 1e6
    ? `${(value / 1e6).toFixed(1).replace(/\.0$/, "")}M`
    : Math.abs(value) >= 1e4
      ? `${(value / 1e3).toFixed(1).replace(/\.0$/, "")}k`
      : String(Math.round(value * 100) / 100);
function chartSeriesView(
  labels: readonly string[],
  series: readonly { name: string; values: readonly number[] }[],
) {
  // Divide before subtracting to keep opposing finite extremes out of Infinity.
  const values = series.flatMap((row) => row.values),
    scale = Math.max(...values.map(Math.abs), 1);
  const normalized = values.map((value) => value / scale),
    max = Math.max(...normalized, 0),
    min = Math.min(...normalized, 0),
    span = max - min || 1;
  const step = labels.length > 1 ? 300 / (labels.length - 1) : 0;
  return {
    labels,
    axis: [max * scale, ((max + min) / 2) * scale, min * scale].map(
      chartNumber,
    ),
    mid: labels.length > 2 ? labels[Math.floor((labels.length - 1) / 2)] : "",
    series: series.map((row, index) => ({
      name: row.name,
      color: chartColors[index],
      values: row.values,
      bars: row.values.map((value) =>
        Math.round(Math.abs(value / scale) * 100),
      ),
      points: row.values
        .map(
          (value, point) =>
            `${(point * step).toFixed(1)},${(100 - ((value / scale - min) / span) * 100).toFixed(1)}`,
        )
        .join(" "),
    })),
    hits: labels.map((label, index) => ({
      x: index * step - step / 2,
      width: step || 300,
      title: `${label}\n${series.map((row) => `${row.name ? `${row.name}: ` : ""}${row.values[index]}`).join("\n")}`,
    })),
  };
}
/** A Chart's view, from its series or from its one list of points. */
export const chartViewOf = (
  chart: Extract<CardEl, { type: "Chart" }>["props"],
) =>
  "series" in chart
    ? chartSeriesView(chart.labels, chart.series)
    : chartSeriesView(
        chart.data.map((point) => point.label),
        [
          {
            name: chart.title || "",
            values: chart.data.map((point) => point.value),
          },
        ],
      );
export type ChartView = ReturnType<typeof chartViewOf>;
/** A label's values in each series: "12 · 3". */
export const chartValues = (view: ChartView, index: number) =>
  view.series.map((series) => chartNumber(series.values[index])).join(" · ");
export function fieldDeltaTone(
  delta?: string,
  good?: string,
): "success" | "destructive" | "neutral" {
  if (!delta || /^\s*[0±=]/.test(delta)) return "neutral";
  return /^\s*[-−↓]/.test(delta) === (good === "down")
    ? "success"
    : "destructive";
}

// ---- LineChart / AreaChart / BarChart (docs/card-charts.md) ----
// Geometry only; the SVG is in CardSeriesChart.svelte. The same layout rules as deco-chat-desktop's src/chart.rs.
export type SeriesChart = Extract<
  CardEl,
  { type: "LineChart" | "AreaChart" | "BarChart" }
>["props"];
export type ChartKind = "line" | "area" | "bar";
export const seriesStroke = [
  "stroke-series-1",
  "stroke-series-2",
  "stroke-series-3",
  "stroke-series-4",
  "stroke-series-5",
  "stroke-series-6",
  "stroke-series-7",
  "stroke-series-8",
] as const;
export const seriesFill = [
  "fill-series-1",
  "fill-series-2",
  "fill-series-3",
  "fill-series-4",
  "fill-series-5",
  "fill-series-6",
  "fill-series-7",
  "fill-series-8",
] as const;
/** Text width in px, estimated (the SVG is laid out before it is drawn). */
const textWidth = (s: string, size = 11) => s.length * size * 0.58;
const f1 = (n: number) => Math.round(n * 10) / 10;
/** A bar with a 4 px round end on the data side and square at the baseline. */
function barPath(
  x: number,
  y: number,
  w: number,
  h: number,
  end: "top" | "right" | "none",
) {
  const r = Math.min(4, w / 2, h / 2);
  if (end === "top")
    return `M${f1(x)},${f1(y + h)}V${f1(y + r)}A${r},${r} 0 0 1 ${f1(x + r)},${f1(y)}H${f1(x + w - r)}A${r},${r} 0 0 1 ${f1(x + w)},${f1(y + r)}V${f1(y + h)}Z`;
  if (end === "right")
    return `M${f1(x)},${f1(y)}H${f1(x + w - r)}A${r},${r} 0 0 1 ${f1(x + w)},${f1(y + r)}V${f1(y + h - r)}A${r},${r} 0 0 1 ${f1(x + w - r)},${f1(y + h)}H${f1(x)}Z`;
  return `M${f1(x)},${f1(y)}h${f1(w)}v${f1(h)}h${f1(-w)}Z`;
}
type Span = [number, number] | null;
/** [bottom, top] of each series at each x: stacked series sit on the ones before. */
function chartSpans(c: SeriesChart): Span[][] {
  const base = c.labels.map(() => 0);
  return c.series.map((s) =>
    s.values.map((v, i): Span => {
      if (v === null) return null;
      if (!c.stack) return [0, v];
      const b = base[i];
      base[i] += v;
      return [b, b + v];
    }),
  );
}
const isTop = (spans: Span[][], si: number, i: number, stack: boolean) =>
  !stack || spans.slice(si + 1).every((o) => !o[i] || o[i][0] === o[i][1]);
const tip = (c: SeriesChart, i: number) => ({
  head: c.labels[i],
  rows: c.series.map((s) => ({
    slot: s.slot,
    label: s.label,
    value:
      s.values[i] === null
        ? "—"
        : chartFormat(s.values[i] as number, c.format, c.currency),
  })),
});
type ChartTip = ReturnType<typeof tip>;

/** Line, area and vertical bars over a value axis, `width` px wide. */
function plotLayout(c: SeriesChart, kind: ChartKind, width: number) {
  const n = c.labels.length,
    h = c.height,
    spans = chartSpans(c);
  const all = spans.flat().filter((s): s is [number, number] => !!s);
  let lo = Math.min(0, ...all.flat()),
    hi = all.length ? Math.max(...all.flat()) : 1;
  if (c.yDomain[0] !== null) lo = c.yDomain[0];
  if (c.yDomain[1] !== null) hi = c.yDomain[1];
  const target = Math.min(6, Math.max(2, h / 40));
  let [a, b, step] = chartTicks(lo, hi, target);
  if (c.yDomain[0] !== null && c.yDomain[1] !== null) [a, b] = [lo, hi];
  const ticks: { v: number; label: string }[] = [];
  for (let i = 0; i <= Math.round((b - a) / step); i++) {
    const v = a + i * step;
    ticks.push({ v, label: chartAxisFormat(v, c.format, b, c.currency) });
  }
  const left = Math.max(...ticks.map((t) => textWidth(t.label))) + 8;
  const plot = { x: left, y: 6, w: width - left - 8, h: h - 26 };
  const yOf = (v: number) => plot.y + plot.h - ((v - a) / (b - a)) * plot.h;
  // Direct end labels (lines and areas, 4 series or fewer) when they don't collide.
  let ends: { y: number; si: number; text: string }[] = [];
  if (kind !== "bar" && c.series.length <= 4 && width > 320) {
    ends = spans
      .map((sp, si) => {
        const last = sp[n - 1];
        return last
          ? {
              y: yOf(last[1]),
              si,
              text:
                c.series.length === 1
                  ? chartFormat(last[1] - last[0], c.format, c.currency)
                  : c.series[si].label,
            }
          : null;
      })
      .filter((e) => e !== null)
      .sort((p, q) => p.y - q.y);
    const lw = Math.max(0, ...ends.map((e) => textWidth(e.text, 11.5)));
    if (
      ends.length &&
      ends.every((e, i) => i === 0 || e.y - ends[i - 1].y >= 14) &&
      lw < width * 0.3
    )
      plot.w = width - left - lw - 14;
    else ends = [];
  }
  const band = plot.w / Math.max(1, n);
  const xOf = (i: number) =>
    kind === "bar"
      ? plot.x + band * (i + 0.5)
      : n === 1
        ? plot.x + plot.w / 2
        : plot.x + (plot.w * i) / (n - 1);
  // x labels: as many as fit, always the last one
  const lw = Math.max(...c.labels.map((l) => textWidth(l) * 1.15)) + 16;
  const every = Math.max(
    1,
    Math.ceil(lw / (kind === "bar" ? band : plot.w / Math.max(1, n - 1))),
  );
  const xLabels: { x: number; text: string; anchor: string }[] = [];
  for (let i = n - 1; i >= 0; i -= every)
    xLabels.push({
      x: xOf(i),
      text: c.labels[i],
      anchor:
        kind !== "bar" && n > 1 && i === 0
          ? "start"
          : kind !== "bar" && n > 1 && i === n - 1
            ? "end"
            : "middle",
    });
  const bars: { d: string; slot: number }[] = [];
  const lines: { d: string; slot: number }[] = [];
  const areas: { d: string; slot: number }[] = [];
  if (kind === "bar") {
    const groups = c.stack ? 1 : c.series.length;
    const thick = Math.min(
      24,
      Math.max(2, (band * 0.72 - 2 * (groups - 1)) / groups),
    );
    const total = thick * groups + 2 * (groups - 1);
    spans.forEach((sp, si) =>
      sp.forEach((v, i) => {
        if (!v) return;
        const x = xOf(i) - total / 2 + (c.stack ? 0 : si) * (thick + 2);
        const gap = c.stack && v[0] !== 0 ? 2 : 0;
        const y0 = yOf(v[0]),
          y1 = yOf(v[1]);
        const top = Math.min(y0, y1),
          hh = Math.max(y0, y1) - top - gap;
        if (hh > 0.5)
          bars.push({
            d: barPath(
              x,
              top,
              thick,
              hh,
              isTop(spans, si, i, c.stack) ? "top" : "none",
            ),
            slot: c.series[si].slot,
          });
      }),
    );
  } else
    spans.forEach((sp, si) => {
      const slot = c.series[si].slot;
      let run = "";
      sp.forEach((v, i) => {
        run += v
          ? `${run && sp[i - 1] ? "L" : "M"}${f1(xOf(i))},${f1(yOf(v[1]))}`
          : "";
      });
      lines.push({ d: run, slot });
      if (kind === "area") {
        let d = "";
        for (let i = 0; i + 1 < n; i++) {
          const p = sp[i],
            q = sp[i + 1];
          if (p && q)
            d += `M${f1(xOf(i))},${f1(yOf(p[1]))}L${f1(xOf(i + 1))},${f1(yOf(q[1]))}L${f1(xOf(i + 1))},${f1(yOf(q[0]))}L${f1(xOf(i))},${f1(yOf(p[0]))}Z`;
        }
        areas.push({ d, slot });
      }
    });
  return {
    height: h,
    plot,
    ticks: ticks.map((t) => ({ ...t, y: Math.round(yOf(t.v)) + 0.5 })),
    xLabels,
    bars,
    lines,
    areas,
    ends: ends.map((e) => ({
      ...e,
      x: xOf(n - 1),
      slot: c.series[e.si].slot,
    })),
    /** The x index under a pointer at px. */
    at: (px: number) =>
      kind === "bar"
        ? Math.min(n - 1, Math.max(0, Math.floor((px - plot.x) / band)))
        : n === 1
          ? 0
          : Math.min(
              n - 1,
              Math.max(0, Math.round(((px - plot.x) / plot.w) * (n - 1))),
            ),
    xOf,
    band,
    points: (i: number) =>
      spans
        .map((sp, si) => ({ v: sp[i], slot: c.series[si].slot }))
        .filter((p) => p.v)
        .map((p) => ({ y: yOf((p.v as [number, number])[1]), slot: p.slot })),
    tip: (i: number) => tip(c, i),
  };
}

/** No labels, or no value in any series. */
export const chartEmpty = (c: SeriesChart) =>
  !c.labels.length || c.series.every((s) => s.values.every((v) => v === null));

/** The chart at a width: `plot` (lines, areas, vertical bars) or `hbar`. Neither when it has no data or no width yet. */
export function chartLayout(c: SeriesChart, kind: ChartKind, width: number) {
  const drawn = width > 0 && !chartEmpty(c);
  const plot = drawn && !c.horizontal ? plotLayout(c, kind, width) : null;
  const hbar = drawn && c.horizontal ? hbarLayout(c, width) : null;
  return { plot, hbar, height: (plot ?? hbar)?.height ?? 0 };
}
export type ChartLayout = ReturnType<typeof chartLayout>;

/** The x index (or the row, with horizontal bars) under a point of the chart; null beside the plot. */
export function chartIndexAt(
  { plot, hbar }: ChartLayout,
  x: number,
  y: number,
) {
  if (plot)
    return x >= plot.plot.x - 8 && x <= plot.plot.x + plot.plot.w + 8
      ? plot.at(x)
      : null;
  if (!hbar?.rows.length) return null;
  return Math.min(
    hbar.rows.length - 1,
    Math.max(0, Math.floor(y / hbar.rows[0].h)),
  );
}

/** Where the pointer is, and the x index (or the row) under it. */
export type ChartHover = { index: number; x: number; y: number };

/** The hover card: every series at that x, with its place inside the SVG (no inline style). */
export function tipBox(
  { plot, hbar, height }: ChartLayout,
  hover: ChartHover | null,
  width: number,
): (ChartTip & { x: number; y: number; w: number; h: number }) | null {
  const t = hover && (plot ?? hbar)?.tip(hover.index);
  if (!t) return null;
  const lw = Math.max(...t.rows.map((r) => textWidth(r.label, 12))),
    vw = Math.max(...t.rows.map((r) => textWidth(r.value, 12) * 1.05));
  const w = Math.max(16 + lw + 16 + vw, textWidth(t.head, 12) * 1.05) + 20,
    h = 32 + t.rows.length * 18 + 4;
  let x = hover.x + 14;
  if (x + w > width) x = Math.max(0, hover.x - 14 - w);
  const y = Math.max(0, Math.min(hover.y - h / 2, height - h));
  return { ...t, x, y, w, h };
}
export type ChartTipBox = NonNullable<ReturnType<typeof tipBox>>;

/** Horizontal bars: a label column, bars from it, the value at the tip. */
function hbarLayout(c: SeriesChart, width: number) {
  const n = c.labels.length,
    spans = chartSpans(c);
  const groups = c.stack ? 1 : c.series.length;
  const thick = groups === 1 ? 16 : 12;
  const rowH = Math.max(26, thick * groups + 2 * (groups - 1) + 12);
  const labelW = Math.min(
    width * 0.38,
    Math.max(...c.labels.map((l) => textWidth(l, 12) * 1.1)) + 16,
  );
  const top = Math.max(1e-9, ...spans.flat().map((s) => (s ? s[1] : 0)));
  const valueOf = (s: [number, number]) =>
    chartFormat(c.stack ? s[1] : s[1] - s[0], c.format, c.currency);
  const valueW =
    Math.max(
      0,
      ...spans.flat().map((s) => (s ? textWidth(valueOf(s), 11.5) : 0)),
    ) + 10;
  const x0 = labelW,
    spanW = Math.max(20, width - valueW - x0);
  const rows = c.labels.map((label, i) => {
    const y = rowH * i,
      yStart = y + rowH / 2 - (thick * groups + 2 * (groups - 1)) / 2;
    const bars: { d: string; slot: number }[] = [];
    const values: { x: number; y: number; text: string }[] = [];
    let end = x0;
    spans.forEach((sp, si) => {
      const v = sp[i];
      if (!v) return;
      const by = yStart + (c.stack ? 0 : si) * (thick + 2);
      const gap = c.stack && v[0] !== 0 ? 2 : 0;
      const xa = x0 + (v[0] / top) * spanW + gap,
        xb = x0 + (v[1] / top) * spanW;
      if (xb - xa > 0.5)
        bars.push({
          d: barPath(
            xa,
            by,
            xb - xa,
            thick,
            isTop(spans, si, i, c.stack) ? "right" : "none",
          ),
          slot: c.series[si].slot,
        });
      if (!c.stack)
        values.push({
          x: Math.max(xb, x0) + 6,
          y: by + thick / 2,
          text: valueOf(v),
        });
      end = Math.max(end, xb);
    });
    if (c.stack) {
      const last = spans
        .map((sp) => sp[i])
        .filter((s) => s !== null)
        .at(-1);
      if (last)
        values.push({ x: end + 6, y: y + rowH / 2, text: valueOf(last) });
    }
    const cut = (s: string) => {
      let t = s;
      if (textWidth(s, 12) * 1.1 <= labelW - 12) return s;
      while (t.length > 1 && textWidth(t + "…", 12) * 1.1 > labelW - 12)
        t = t.slice(0, -1);
      return t === s ? s : t + "…";
    };
    return { y, h: rowH, label: cut(label), full: label, bars, values };
  });
  return { height: rowH * n, x0, rows, tip: (i: number) => tip(c, i) };
}

/** A small line without axes, 4 px inside a `width` × `height` box; the last point is marked. */
export function sparkPath(
  values: readonly (number | null)[],
  width: number,
  height: number,
) {
  const pts = values
    .map((v, i) => (v === null ? null : ([i, v] as const)))
    .filter((p) => p !== null);
  if (pts.length < 2) return null;
  const vs = pts.map((p) => p[1]),
    lo = Math.min(...vs),
    span = Math.max(...vs) - lo || 1;
  const at = (i: number, v: number) =>
    [
      f1(4 + ((width - 8) * i) / (values.length - 1)),
      f1(height - 4 - ((v - lo) / span) * (height - 8)),
    ] as const;
  const xy = pts.map(([i, v]) => at(i, v));
  return {
    d: xy.map(([x, y], k) => `${k ? "L" : "M"}${x},${y}`).join(""),
    last: xy[xy.length - 1],
  };
}
