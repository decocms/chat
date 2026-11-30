// Number and axis formats of the card charts (docs/card-charts.md), in Brazilian Portuguese.
// The same rules as deco-chat-desktop's src/chart.rs, so both clients print the same text.

export type ChartFormat =
  "number" | "compact" | "percent" | "currency" | "date";
export const CHART_FORMATS: readonly ChartFormat[] = [
  "number",
  "compact",
  "percent",
  "currency",
  "date",
];
const SYMBOL: Record<string, string> = { USD: "US$", EUR: "€", GBP: "£" };
export const currencySymbol = (code?: string) => SYMBOL[code ?? ""] ?? "R$";

/** 1234.5 → "1.234,5": at most `dec` decimals, trailing zeros cut unless `fixed`. */
function decimal(v: number, dec: number, fixed = false) {
  let [int, frac = ""] = Math.abs(v).toFixed(dec).split(".");
  if (!fixed) frac = frac.replace(/0+$/, "");
  int = int.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const out = frac ? `${int},${frac}` : int;
  return v < 0 && /[1-9]/.test(out) ? `−${out}` : out;
}
function compact(v: number) {
  const a = Math.abs(v);
  const [d, unit] =
    a >= 1e9
      ? [1e9, " bi"]
      : a >= 1e6
        ? [1e6, " mi"]
        : a >= 1e3
          ? [1e3, " mil"]
          : [1, ""];
  return d === 1
    ? decimal(v, 2)
    : `${decimal(v / d, a / d >= 100 ? 0 : 1)}${unit}`;
}
export function chartFormat(
  v: number,
  format: ChartFormat = "number",
  currency?: string,
): string {
  switch (format) {
    case "compact":
      return compact(v);
    case "percent":
      return `${decimal(v * 100, Math.abs(v * 100) >= 10 ? 0 : 1)}%`;
    case "currency":
      return Math.abs(v) >= 1e5
        ? `${currencySymbol(currency)} ${compact(v)}`
        : `${currencySymbol(currency)} ${decimal(v, 2, true)}`;
    case "date": {
      const d = new Date(v);
      const two = (n: number) => String(n).padStart(2, "0");
      return Number.isNaN(d.getTime())
        ? ""
        : `${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}`;
    }
    default:
      return decimal(v, 2);
  }
}
/** Axis labels: an axis that reaches 10,000 is compact. */
export function chartAxisFormat(
  v: number,
  format: ChartFormat,
  top: number,
  currency?: string,
) {
  if (format === "number" && Math.abs(top) >= 1e4) return compact(v);
  if (format === "currency")
    return `${currencySymbol(currency)} ${Math.abs(top) >= 1e4 ? compact(v) : decimal(v, 2)}`;
  return chartFormat(v, format, currency);
}
/** "+18%" / "−27%". */
export function chartDelta(d: number) {
  const p = d * 100,
    s = decimal(Math.abs(p), Math.abs(p) >= 9.5 ? 0 : 1);
  return p > 0 ? `+${s}%` : p < 0 ? `−${s}%` : "0%";
}
/** An ISO date ("2026-11-28…") → "28/11"; other text as is. */
export const chartXLabel = (s: string) =>
  /^\d{4}-\d\d-\d\d/.test(s) ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : s;
/** Round ticks (1, 2, 2.5 or 5 × 10ⁿ) that cover lo..hi: [lo, hi, step]. */
export function chartTicks(
  lo: number,
  hi: number,
  target: number,
): [number, number, number] {
  if (hi - lo < 1e-12) hi = lo + (lo === 0 ? 1 : Math.abs(lo));
  const raw = (hi - lo) / target,
    mag = 10 ** Math.floor(Math.log10(raw));
  const step =
    [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw * 0.999) ??
    10 * mag;
  return [Math.floor(lo / step) * step, Math.ceil(hi / step) * step, step];
}
