// Browser RUM on the server (shared/rum.ts has the wire format, web/features/rum/ the page's side). A report is
// rolled up on arrival, so no raw row is kept per page or error:
// - rum_rollup: one row per hour, metric and device class: n (count), sum, and the 16 histogram buckets b0…b15
//   (RUM_VALUES bounds). Metrics: session, vitals (sampled sessions), error, longtask (n = tasks, sum = ms),
//   unclean:<route> (heap at exit in the buckets), each value in RUM_VALUES, nav:<kind>:<source> (switch time),
//   idb_read (ms), render:<kind> (messages ready → paint, ms), nav_rows:<kind> (messages drawn), sync:<room|dm>
//   (n = syncs after a local draw, sum = fresh ones), type_lat (keystroke → screen, ms), type_jank (frame durations
//   while typing, ms), type_slow (sum = ms in frames over JANK_MS while typing), navs and inputs (counters).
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
  boundsOf,
  fillMetric,
  navMetric,
  NAV_BOUNDS,
  FRAME_BOUNDS,
  JANK_MS,
  RUM_NAV_KINDS,
  RUM_NAV_SOURCES,
  type RumReportBody,
  type RumValue,
} from "../shared/rum";

const HOUR = 3_600_000,
  DAY = 86_400_000;
const UNKNOWN_DEVICE = "unknown";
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
/** One rollup row to add. An unclean signal uses the marked page's device class. */
type Add = {
  metric: string;
  n: number;
  sum: number;
  b?: Record<number, number>;
  dev?: string;
};

/** The rollup rows of one report (one per metric; values with their bucket). */
export function rollupOf(body: RumReportBody): Add[] {
  const out: Add[] = [];
  if (body.start) {
    out.push({ metric: "session", n: 1, sum: 0 });
    if (body.sampled) out.push({ metric: "vitals", n: 1, sum: 0 });
  }
  for (const [k, v] of Object.entries(body.values ?? {}) as [RumValue, number | undefined][])
    if (v !== undefined && RUM_VALUES[k]) out.push({ metric: k, n: 1, sum: v, b: { [bucketOf(RUM_VALUES[k], v)]: 1 } });
  if (body.lt?.n) out.push({ metric: "longtask", n: body.lt.n, sum: body.lt.ms });
  const errs = (body.errors ?? []).reduce((t, e) => t + e.n, 0);
  if (errs) out.push({ metric: "error", n: errs, sum: 0 });
  for (const u of body.unclean ?? [])
    out.push({
      metric: `unclean:${u.route}`,
      n: 1,
      sum: u.heap ?? 0,
      dev: u.dev ? deviceKey(u.dev) : UNKNOWN_DEVICE,
      ...(u.heap !== undefined
        ? { b: { [bucketOf(RUM_VALUES.heap_max, u.heap)]: 1 } }
        : {}),
    });
  // Navigations: one row per kind and source, however many the report carries.
  const hist = new Map<string, Required<Omit<Add, "dev">>>();
  const into = (metric: string, v: number) => {
    const a = hist.get(metric) ?? { metric, n: 0, sum: 0, b: {} },
      i = bucketOf(boundsOf(metric) ?? NAV_BOUNDS, v);
    a.n++;
    a.sum += v;
    a.b[i] = (a.b[i] ?? 0) + 1;
    hist.set(metric, a);
  };
  for (const x of body.navs ?? []) {
    into(navMetric(x.kind, x.src), x.ms);
    if (x.idb !== undefined) into("idb_read", x.idb);
    if (x.render !== undefined) into(`render:${x.kind}`, x.render);
    if (x.rows !== undefined) into(`nav_rows:${x.kind}`, x.rows);
  }
  for (const x of body.fills ?? []) into(fillMetric(x.src), x.ms);
  // Typing: the page's histograms as they are (n = the count of values).
  for (const [metric, h] of [
    ["type_lat", body.typing?.lat],
    ["type_jank", body.typing?.frame],
  ] as const) {
    const count = h?.b.reduce((t, c) => t + c, 0) ?? 0;
    if (h && count) out.push({ metric, n: count, sum: h.sum, b: Object.fromEntries(h.b.map((c, i) => [i, c]).filter(([, c]) => c)) });
  }
  // Typing time in janky frames (sum, ms); its share of type_jank's sum does not depend on the refresh rate.
  if (body.typing?.frame && body.typing.slow !== undefined) out.push({ metric: "type_slow", n: 0, sum: Math.min(body.typing.slow, body.typing.frame.sum) });
  out.push(...hist.values());
  // Syncs after a local draw: n = syncs, sum = the fresh ones (no new message).
  for (const kind of ["room", "dm"] as const) {
    const xs = (body.syncs ?? []).filter((x) => x.kind === kind);
    if (xs.length) out.push({ metric: `sync:${kind}`, n: xs.length, sum: xs.filter((x) => x.fresh).length });
  }
  if (body.counts?.navs) out.push({ metric: "navs", n: body.counts.navs, sum: 0 });
  if (body.counts?.inputs) out.push({ metric: "inputs", n: body.counts.inputs, sum: 0 });
  return out;
}

/** POST /api/metrics/rum, after the schema check: the report's rollup rows and error fingerprints in one batch.
 *  Never throws: the numbers are best effort. */
export async function recordRum(env: { DB: Db }, body: RumReportBody, now = Date.now()) {
  const hour = Math.floor(now / HOUR) * HOUR,
    dev = deviceKey(body.dev),
    dayStart = Math.floor(now / DAY) * DAY;
  const stmts = rollupOf(body).map((a) =>
    env.DB.prepare(UPSERT).bind(
      hour,
      a.metric,
      a.dev ?? dev,
      a.n,
      a.sum,
      ...B.map((_, i) => a.b?.[i] ?? 0),
    ),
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
    // A family ("unclean:room" → "unclean", "nav:room:cache" → "nav") also sums under its first part.
    const metric = r.metric.split(":")[0]!;
    const a = all.get(metric) ?? emptyAgg();
    add(a, r);
    all.set(metric, a);
    if (metric !== r.metric) {
      const x = all.get(r.metric) ?? emptyAgg();
      add(x, r);
      all.set(r.metric, x);
    }
    // Fold older installed-web rows into the same counts and histogram buckets.
    const dev = r.dev.replace("/pwa/", "/web/");
    const d = byDev.get(dev) ?? new Map<string, Agg>();
    for (const k of metric === r.metric ? [metric] : [metric, r.metric]) {
      const da = d.get(k) ?? emptyAgg();
      add(da, r);
      d.set(k, da);
    }
    byDev.set(dev, d);
  }
  return { all, byDev };
}
const per1k = (n: number, sessions: number) => (sessions ? ((n / sessions) * 1000).toFixed(1) : "?");
/** A quantile of a metric's buckets, as text ("?" without values, ">5000 ms" past the last bound). */
function qa(a: Agg | undefined, metric: string, p: number, unit = "") {
  const bounds = boundsOf(metric);
  const r = a && bounds ? histQuantile(bounds, a.b, p) : null;
  if (!r) return "?";
  const v = metric === "cls" ? (r.v / 1000).toFixed(2) : `${r.v}${unit}`;
  return r.over ? `>${v}` : v;
}
const q = (m: Map<string, Agg>, metric: string, p: number, unit = "") => qa(m.get(metric), metric, p, unit);
const perSession = (n: number, sessions: number) => (sessions ? (n / sessions).toFixed(1) : "?");

/** The RUM lines of the product report (src/reports.ts productReport). */
export async function rumLine(env: { DB: Db }, now = Date.now()) {
  const end = Math.floor(now / HOUR) * HOUR;
  const from = end - DAY;
  const rows = (
    await env.DB.prepare(`SELECT metric, dev, n, sum, ${B.join(", ")} FROM rum_rollup WHERE hour >= ? AND hour < ?`).bind(from, end).all<Row>()
  ).results;
  const { all, byDev } = sumRollup(rows);
  const sessions = all.get("session")?.n ?? 0;
  if (!sessions) return "";
  const n = (m: Map<string, Agg>, k: string) => m.get(k)?.n ?? 0;
  const unclean = [...all].filter(([k]) => k.startsWith("unclean:")).map(([k, a]) => `${k.slice(8)} ${a.n}`).join(", ");
  const errors = (
    await env.DB.prepare(`SELECT kind, msg, src, line, n FROM rum_errors WHERE last_seen >= ? ORDER BY n DESC LIMIT 5`).bind(now - DAY).all<{ kind: string; msg: string; src: string; line: number; n: number }>()
  ).results;
  // Rooms and DMs only: a thread of an open room is always local, so it would raise the share.
  const roomNavs = [...all].filter(([k]) => /^nav:(room|dm):/.test(k)),
    navN = roomNavs.reduce((t, [, a]) => t + a.n, 0),
    fromIdb = roomNavs.filter(([k]) => k.endsWith(":idb_full")).reduce((t, [, a]) => t + a.n, 0);
  const pct = (x: number, of: number) => (of ? `${Math.round((100 * x) / of)}%` : "?");
  const sync = all.get("sync");
  const syncLine = (["room", "dm"] as const)
    .map((k) => all.get(`sync:${k}`))
    .map((a, i) => (a?.n ? `${i ? "DM" : "sala"} ${pct(a.sum, a.n)} de ${a.n}` : ""))
    .filter(Boolean)
    .join(", ");
  const navLine = RUM_NAV_KINDS.flatMap((kind) =>
    RUM_NAV_SOURCES.flatMap((src) => {
      const k = navMetric(kind, src);
      return n(all, k) ? [`${kind}/${src} ${q(all, k, 0.5, " ms")} / ${q(all, k, 0.95, " ms")} (${n(all, k)})`] : [];
    }),
  ).join(" · ");
  const fillLine = RUM_NAV_SOURCES.flatMap((src) => {
    const k = fillMetric(src);
    return n(all, k) ? [`${src} ${q(all, k, 0.5, " ms")} / ${q(all, k, 0.95, " ms")} (${n(all, k)})`] : [];
  }).join(" · ");
  const renderLine = RUM_NAV_KINDS.flatMap((kind) => {
    const k = `render:${kind}`;
    return n(all, k) ? [`${kind} ${q(all, k, 0.5, " ms")} / ${q(all, k, 0.95, " ms")} (${n(all, k)})`] : [];
  }).join(" · ");
  // Frames while typing: the share over JANK_MS (the buckets past its bound) and the frames per second.
  // Typing: the share of typing time in frames over JANK_MS, and the frames over it.
  const jank = (m: Map<string, Agg>) => {
    const a = m.get("type_jank");
    if (!a?.n) return { share: "?", frames: 0, fps: "?" };
    const slow = a.b.slice(bucketOf(FRAME_BOUNDS, JANK_MS) + 1).reduce((t, c) => t + c, 0);
    return {
      share: pct(m.get("type_slow")?.sum ?? 0, a.sum),
      frames: slow,
      fps: a.sum ? Math.round((a.n * 1000) / a.sum).toString() : "?",
    };
  };
  const typing = jank(all);
  const devs = [...byDev]
    .filter(([dev]) => dev !== UNKNOWN_DEVICE)
    .sort((a, b) => n(b[1], "session") - n(a[1], "session"))
    .slice(0, 6)
    .map(([dev, m]) => {
      const s = n(m, "session");
      return `\n  - \`${dev}\` ${s} sessões · erros ${per1k(n(m, "error"), s)}/1k · saídas sujas ${per1k(n(m, "unclean"), s)}/1k · LCP p75 ${q(m, "lcp", 0.75, " ms")} · INP p75 ${q(m, "inp", 0.75, " ms")} · heap p95 ${q(m, "heap_p95", 0.95, " MB")} · boot sala p50 ${q(m, "boot_room", 0.5, " ms")} · troca p50 / p95 ${q(m, "nav", 0.5, " ms")} / ${q(m, "nav", 0.95, " ms")} (${n(m, "nav")}) · render p50 / p95 ${q(m, "render", 0.5, " ms")} / ${q(m, "render", 0.95, " ms")} · digitação p50 / p95 ${q(m, "type_lat", 0.5, " ms")} / ${q(m, "type_lat", 0.95, " ms")} · tempo em quadros lentos ao digitar ${jank(m).share}`;
    })
    .join("");
  return (
    `\n- Navegador (RUM, 24 horas UTC completas de recepção): **${sessions}** sessões (${n(all, "vitals")} com Web Vitals)` +
    `\n  - Erros JS: **${per1k(n(all, "error"), sessions)}/1k sessões** (${n(all, "error")}) · saídas sujas (crash, OOM, kill): **${per1k(n(all, "unclean"), sessions)}/1k**${unclean ? ` (${unclean})` : ""} · heap na saída suja p50 ${qa(all.get("unclean"), "heap_max", 0.5, " MB")}` +
    `\n  - Heap p95 por sessão: p95 ${q(all, "heap_p95", 0.95, " MB")} · máximo p95 ${q(all, "heap_max", 0.95, " MB")}` +
    `\n  - LCP p75 ${q(all, "lcp", 0.75, " ms")} · INP p75 ${q(all, "inp", 0.75, " ms")} · CLS p75 ${q(all, "cls", 0.75)} · tarefas longas ${n(all, "longtask")} (${Math.round((all.get("longtask")?.sum ?? 0) / 1000)} s)` +
    `\n  - Boot: app p50 / p95 ${q(all, "boot_app", 0.5, " ms")} / ${q(all, "boot_app", 0.95, " ms")} · primeira sala p50 / p95 ${q(all, "boot_room", 0.5, " ms")} / ${q(all, "boot_room", 0.95, " ms")}` +
    `\n  - Trocas de sala/thread/DM (intenção → mensagens pintadas): **${n(all, "navs")}** (${perSession(n(all, "navs"), sessions)} por sessão, ${n(all, "nav")} medidas) · entradas (toques, cliques, teclas) ${n(all, "inputs")} (${perSession(n(all, "inputs"), sessions)} por sessão)` +
    (navLine ? `\n  - Troca p50 / p95 por tipo e origem: ${navLine}` : "") +
    (fillLine ? `\n  - Thread com a tela cheia (15 mensagens) p50 / p95 por origem: ${fillLine}` : "") +
    `\n  - Salas e DMs servidas do IndexedDB (ou da memória) sem esperar o servidor: **${pct(fromIdb, navN)}** de ${navN} · IndexedDB em dia na abertura (o servidor não trouxe mensagem nova): **${pct(sync?.sum ?? 0, sync?.n ?? 0)}**${syncLine ? ` (${syncLine})` : ""} · leitura do IndexedDB p50 / p95 ${q(all, "idb_read", 0.5, " ms")} / ${q(all, "idb_read", 0.95, " ms")}` +
    `\n  - Render (mensagens prontas → pintadas; o resto da troca é espera pelos dados) p50 / p95: **${q(all, "render", 0.5, " ms")} / ${q(all, "render", 0.95, " ms")}**${renderLine ? ` (${renderLine})` : ""} · mensagens desenhadas por troca p50 / p95 ${q(all, "nav_rows", 0.5)} / ${q(all, "nav_rows", 0.95)}` +
    `\n  - Digitação no composer: tecla → tela p50 / p95 **${q(all, "type_lat", 0.5, " ms")} / ${q(all, "type_lat", 0.95, " ms")}** (${n(all, "type_lat")} teclas) · tempo em quadros > ${JANK_MS} ms ao digitar: **${typing.share}** (${typing.frames} de ${n(all, "type_jank")} quadros) · ${typing.fps} fps efetivos` +
    `\n  - Cobertura do IndexedDB no início da sessão (salas e DMs suas salvas; threads não contadas): salas p50 ${q(all, "cov_room", 0.5, "%")} · DMs p50 ${q(all, "cov_dm", 0.5, "%")}` +
    `\n  - Por dispositivo (os/navegador/app/largura):${devs}` +
    (errors.length ? `\n  - Erros vistos nas últimas 24h (total desde a 1ª vez): ${errors.map((e) => `\`${e.msg.slice(0, 100)}\` ${e.src}:${e.line} ×${e.n}`).join(" · ")}` : "")
  );
}
