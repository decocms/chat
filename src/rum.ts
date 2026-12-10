// Browser RUM on the server (shared/rum.ts has the wire format, web/features/rum/ the page's side). A report is
// rolled up on arrival, so no raw row is kept per page or error:
// - rum_rollup: one row per hour, metric and device class: n (count), sum, and the 16 histogram buckets b0…b15
//   (RUM_VALUES bounds). Metrics: session, vitals (sampled sessions), error, longtask (n = tasks, sum = ms),
//   unclean:<route> (heap at exit in the buckets), and each value in RUM_VALUES.
// - rum_errors: one row per error fingerprint (kind, message, file, line): count, first and last seen. At most
//   RUM_NEW_ERRORS_PER_DAY new fingerprints a day; past that an error only counts in the rollup.
// The cron (src/index.ts scheduled) deletes rows older than RUM_KEEP_DAYS.
import {
  RUM_BUCKETS,
  RUM_KEEP_DAYS,
  RUM_NEW_ERRORS_PER_DAY,
  RUM_VALUES,
  bucketOf,
  deviceKey,
  histQuantile,
  errorSource,
  normalizeErrorMessage,
  type RumReportBody,
  type RumValue,
} from "../shared/rum";

const HOUR = 3_600_000,
  DAY = 86_400_000;
const B = Array.from({ length: RUM_BUCKETS }, (_, i) => `b${i}`);
export const RUM_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS rum_rollup (hour INTEGER NOT NULL, metric TEXT NOT NULL, dev TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, sum REAL NOT NULL DEFAULT 0, ${B.map((b) => `${b} INTEGER NOT NULL DEFAULT 0`).join(", ")}, PRIMARY KEY (hour, metric, dev))`,
  `CREATE TABLE IF NOT EXISTS rum_errors (fp TEXT PRIMARY KEY, kind TEXT NOT NULL, msg TEXT NOT NULL, src TEXT NOT NULL, line INTEGER NOT NULL, dev TEXT NOT NULL, n INTEGER NOT NULL, first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS rum_errors_first ON rum_errors (first_seen)`,
  `CREATE INDEX IF NOT EXISTS rum_errors_last ON rum_errors (last_seen)`,
];
const UPSERT = `INSERT INTO rum_rollup (hour, metric, dev, n, sum, ${B.join(", ")}) VALUES (?, ?, ?, ?, ?, ${B.map(() => "?").join(", ")})
  ON CONFLICT (hour, metric, dev) DO UPDATE SET n = n + excluded.n, sum = sum + excluded.sum, ${B.map((b) => `${b} = ${b} + excluded.${b}`).join(", ")}`;

type Db = Pick<D1Database, "prepare" | "batch">;
type Add = { metric: string; n: number; sum: number; bucket?: number };

/** The rollup rows of one report (one per metric; values with their bucket). */
export function rollupOf(body: RumReportBody): Add[] {
  const out: Add[] = [];
  if (body.start) {
    out.push({ metric: "session", n: 1, sum: 0 });
    if (body.sampled) out.push({ metric: "vitals", n: 1, sum: 0 });
  }
  for (const [k, v] of Object.entries(body.values ?? {}) as [RumValue, number | undefined][])
    if (v !== undefined && RUM_VALUES[k]) out.push({ metric: k, n: 1, sum: v, bucket: bucketOf(RUM_VALUES[k], v) });
  if (body.lt?.n) out.push({ metric: "longtask", n: body.lt.n, sum: body.lt.ms });
  const errs = (body.errors ?? []).reduce((t, e) => t + e.n, 0);
  if (errs) out.push({ metric: "error", n: errs, sum: 0 });
  for (const u of body.unclean ?? [])
    out.push({ metric: `unclean:${u.route}`, n: 1, sum: u.heap ?? 0, ...(u.heap !== undefined ? { bucket: bucketOf(RUM_VALUES.heap_max, u.heap) } : {}) });
  return out;
}

/** POST /api/metrics/rum, after the schema check: the report's rollup rows and error fingerprints in one batch.
 *  Never throws: the numbers are best effort. */
export async function recordRum(env: { DB: Db }, body: RumReportBody, now = Date.now()) {
  const hour = Math.floor(now / HOUR) * HOUR,
    dev = deviceKey(body.dev),
    dayStart = Math.floor(now / DAY) * DAY;
  const stmts = rollupOf(body).map((a) =>
    env.DB.prepare(UPSERT).bind(hour, a.metric, dev, a.n, a.sum, ...B.map((_, i) => (i === a.bucket ? 1 : 0))),
  );
  for (const e of body.errors ?? []) {
    // The page normalized it already; again here, since a report can come from anything.
    const msg = normalizeErrorMessage(e.msg),
      src = errorSource(e.src),
      fp = `${e.kind}|${msg}|${src}|${e.line}`;
    stmts.push(
      env.DB.prepare(`UPDATE rum_errors SET n = n + ?, last_seen = ? WHERE fp = ?`).bind(e.n, now, fp),
      env.DB.prepare(
        `INSERT INTO rum_errors (fp, kind, msg, src, line, dev, n, first_seen, last_seen) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
         WHERE NOT EXISTS (SELECT 1 FROM rum_errors WHERE fp = ?) AND (SELECT count(*) FROM rum_errors WHERE first_seen >= ?) < ${RUM_NEW_ERRORS_PER_DAY}`,
      ).bind(fp, e.kind, msg, src, e.line, dev, e.n, now, now, fp, dayStart),
    );
  }
  if (!stmts.length) return;
  try {
    await env.DB.batch(stmts);
  } catch (error) {
    console.error("rum rollup failed", { error: String(error) });
  }
}

/** The cron: rows older than RUM_KEEP_DAYS go. */
export async function pruneRum(env: { DB: Db }, now = Date.now()) {
  const old = now - RUM_KEEP_DAYS * DAY;
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM rum_rollup WHERE hour < ?`).bind(old),
    env.DB.prepare(`DELETE FROM rum_errors WHERE last_seen < ?`).bind(old),
  ]);
}

type Row = { metric: string; dev: string; n: number; sum: number } & Record<string, number>;
type Agg = { n: number; sum: number; b: number[] };
const emptyAgg = (): Agg => ({ n: 0, sum: 0, b: Array(RUM_BUCKETS).fill(0) });
function add(into: Agg, r: Row) {
  into.n += r.n;
  into.sum += r.sum;
  for (let i = 0; i < RUM_BUCKETS; i++) into.b[i]! += r[`b${i}`] ?? 0;
}
/** The window's rollup summed by metric, overall ("*") and by device class. */
export function sumRollup(rows: readonly Row[]) {
  const all = new Map<string, Agg>(),
    byDev = new Map<string, Map<string, Agg>>();
  for (const r of rows) {
    const metric = r.metric.startsWith("unclean:") ? "unclean" : r.metric;
    const a = all.get(metric) ?? emptyAgg();
    add(a, r);
    all.set(metric, a);
    if (metric !== r.metric) {
      const x = all.get(r.metric) ?? emptyAgg();
      add(x, r);
      all.set(r.metric, x);
    }
    const d = byDev.get(r.dev) ?? new Map<string, Agg>();
    const da = d.get(metric) ?? emptyAgg();
    add(da, r);
    d.set(metric, da);
    byDev.set(r.dev, d);
  }
  return { all, byDev };
}
const per1k = (n: number, sessions: number) => (sessions ? ((n / sessions) * 1000).toFixed(1) : "?");
/** A quantile of a metric's buckets, as text ("?" without values, ">5000 ms" past the last bound). */
function qa(a: Agg | undefined, metric: RumValue, p: number, unit = "") {
  const r = a ? histQuantile(RUM_VALUES[metric], a.b, p) : null;
  if (!r) return "?";
  const v = metric === "cls" ? (r.v / 1000).toFixed(2) : `${r.v}${unit}`;
  return r.over ? `>${v}` : v;
}
const q = (m: Map<string, Agg>, metric: RumValue, p: number, unit = "") => qa(m.get(metric), metric, p, unit);

/** The RUM lines of the product report (src/reports.ts productReport): the last 24 hours. */
export async function rumLine(env: { DB: Db }, now = Date.now()) {
  const from = Math.floor((now - DAY) / HOUR) * HOUR;
  const rows = (
    await env.DB.prepare(`SELECT metric, dev, n, sum, ${B.join(", ")} FROM rum_rollup WHERE hour >= ?`).bind(from).all<Row>()
  ).results;
  const { all, byDev } = sumRollup(rows);
  const sessions = all.get("session")?.n ?? 0;
  if (!sessions) return "";
  const n = (m: Map<string, Agg>, k: string) => m.get(k)?.n ?? 0;
  const unclean = [...all].filter(([k]) => k.startsWith("unclean:")).map(([k, a]) => `${k.slice(8)} ${a.n}`).join(", ");
  const errors = (
    await env.DB.prepare(`SELECT kind, msg, src, line, n FROM rum_errors WHERE last_seen >= ? ORDER BY n DESC LIMIT 5`).bind(now - DAY).all<{ kind: string; msg: string; src: string; line: number; n: number }>()
  ).results;
  const devs = [...byDev]
    .sort((a, b) => n(b[1], "session") - n(a[1], "session"))
    .slice(0, 6)
    .map(([dev, m]) => {
      const s = n(m, "session");
      return `\n  - \`${dev}\` ${s} sessões · erros ${per1k(n(m, "error"), s)}/1k · saídas sujas ${per1k(n(m, "unclean"), s)}/1k · LCP p75 ${q(m, "lcp", 0.75, " ms")} · INP p75 ${q(m, "inp", 0.75, " ms")} · heap p95 ${q(m, "heap_p95", 0.95, " MB")} · boot sala p50 ${q(m, "boot_room", 0.5, " ms")}`;
    })
    .join("");
  return (
    `\n- Navegador (RUM, últimas 24h): **${sessions}** sessões (${n(all, "vitals")} com Web Vitals)` +
    `\n  - Erros JS: **${per1k(n(all, "error"), sessions)}/1k sessões** (${n(all, "error")}) · saídas sujas (crash, OOM, kill): **${per1k(n(all, "unclean"), sessions)}/1k**${unclean ? ` (${unclean})` : ""} · heap na saída suja p50 ${qa(all.get("unclean"), "heap_max", 0.5, " MB")}` +
    `\n  - Heap p95 por sessão: p95 ${q(all, "heap_p95", 0.95, " MB")} · máximo p95 ${q(all, "heap_max", 0.95, " MB")}` +
    `\n  - LCP p75 ${q(all, "lcp", 0.75, " ms")} · INP p75 ${q(all, "inp", 0.75, " ms")} · CLS p75 ${q(all, "cls", 0.75)} · tarefas longas ${n(all, "longtask")} (${Math.round((all.get("longtask")?.sum ?? 0) / 1000)} s)` +
    `\n  - Boot: app p50 / p95 ${q(all, "boot_app", 0.5, " ms")} / ${q(all, "boot_app", 0.95, " ms")} · primeira sala p50 / p95 ${q(all, "boot_room", 0.5, " ms")} / ${q(all, "boot_room", 0.95, " ms")}` +
    `\n  - Por dispositivo (os/navegador/app/largura):${devs}` +
    (errors.length ? `\n  - Erros mais comuns (total desde a 1ª vez): ${errors.map((e) => `\`${e.msg.slice(0, 100)}\` ${e.src}:${e.line} ×${e.n}`).join(" · ")}` : "")
  );
}
