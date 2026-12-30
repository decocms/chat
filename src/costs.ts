// What deco.chat costs, for the report rooms' app apps/gastos.html (deco_chat_costs, Gui #7017/#7020). One tree, each
// dollar in exactly one leaf: Cloudflare by resource (only deco.chat's own Worker, Durable Objects, D1, R2, KV, Workers AI
// model, SFU app, email domain: the account holds many other products), models (the events that record their real cost,
// and the hub router), fixed (the Workers Paid base). Per UTC day for this window and the one before.
// Cloudflare is priced at its marginal list price (https://developers.cloudflare.com/workers/platform/pricing/ and each
// product's pricing page): the monthly allowances are left out, so this is an upper bound; the allowances show in
// `balances`. The call recorder container (chat-recorder) is priced from the minutes recorded × its instance type, also
// an upper bound (billed CPU is active CPU only). Up to four Cloudflare GraphQL calls (two per half: Cloudflare answers ≤ ~32 days) and two D1 queries per window.
// The result is stored in D1 for 10 minutes per window and recomputed by one isolate at a time (sharedReport, like the
// AI spend), with the colo's Cache API and one read per isolate at a time in front; a Cloudflare failure is kept for
// 1 minute and named in `errors`.
// The models read the AI spend's rollup per UTC day (src/aiSpendStore.ts spendRows), not every cost event and router
// decision of the two windows: those two scans (~300k rows, ~2.3 s of D1 time with a cold cache) put D1 into
// "overloaded" on 2026-12-22. call_recorded is not in the rollup; it is a few dozen rows per 60 days, read on
// events_name_ts and compared with cost_days (src/productData.ts).
import * as z from "zod/mini";
import { type CostsReport, type InfraWindow } from "../shared/schemas";
import type { Env } from "./index";
import { readAnalyticsResponse, parseSpendKey, reportError } from "./report-analytics";
import { COST_EVENTS } from "./costEvents";
import { CALL_RECORDED, checked, sameCosts } from "./productData";
import { ROUTER, sharedReport, spendRows, type StoreDb } from "./aiSpendStore";
import { WHISPER_MODEL } from "./speechToText";

const DAY = 86_400_000;
const GB = 1e9;
const M = 1e6;
// deco.chat's own resources (wrangler.jsonc). The KV is OAUTH_KV; the D1 is DB; the bucket is FILES.
const SCRIPT = "chat";
const D1_ID = "8bcfa4db-cab3-4282-91ce-97f81d551565";
const BUCKET = "chat-files";
const KV_ID = "21d1c87a65a344729b7b707f36ebb203";
const EMAIL_DOMAIN = "chat.decocms.com";
// The recorder's container, standard-2: 1 vCPU, 6 GiB, 12 GB disk (recorder/wrangler.jsonc), per minute.
const RECORDER_PER_MIN = 60 * (1 * 0.00002 + 6 * 0.0000025 + 12 * 0.00000007);

/** USD per unit. `label` is what the app shows next to the leaf. */
export const PRICE = {
  workers_requests: { usd: 0.3 / M, label: "US$ 0,30 / 1M" },
  workers_cpu: { usd: 0.02 / M, label: "US$ 0,02 / 1M ms" },
  do_requests: { usd: 0.15 / M, label: "US$ 0,15 / 1M" },
  do_duration: { usd: 12.5 / M, label: "US$ 12,50 / 1M GB-s" },
  do_rows_read: { usd: 0.001 / M, label: "US$ 0,001 / 1M" },
  do_rows_written: { usd: 1 / M, label: "US$ 1,00 / 1M" },
  d1_rows_read: { usd: 0.001 / M, label: "US$ 0,001 / 1M" },
  d1_rows_written: { usd: 1 / M, label: "US$ 1,00 / 1M" },
  d1_storage: { usd: 0.75 / 30, label: "US$ 0,75 / GB-mês" },
  r2_class_a: { usd: 4.5 / M, label: "US$ 4,50 / 1M" },
  r2_class_b: { usd: 0.36 / M, label: "US$ 0,36 / 1M" },
  r2_storage: { usd: 0.015 / 30, label: "US$ 0,015 / GB-mês" },
  kv_reads: { usd: 0.5 / M, label: "US$ 0,50 / 1M" },
  kv_writes: { usd: 5 / M, label: "US$ 5,00 / 1M" },
  workers_ai: { usd: 0.011 / 1000, label: "US$ 0,011 / 1k neurons" },
  sfu_egress: { usd: 0.05, label: "US$ 0,05 / GB" },
  email: { usd: 0.35 / 1000, label: "US$ 0,35 / 1k" },
  recorder: { usd: RECORDER_PER_MIN, label: "standard-2 / min" },
} as const;
type Leaf = CostsReport["branches"][number]["leaves"][number];

/** R2 operations: deletes and aborts are free, reads (Get/Head) are class B, everything else class A. */
export const r2Class = (action: string): "a" | "b" | null =>
  /^(Delete|AbortMultipart)/.test(action) ? null : /^(Get|Head|UsageSummary)/.test(action) ? "b" : "a";

const num = z.nullable(z.optional(z.number()));
const rows = () =>
  z.optional(
    z.nullable(
      z.array(z.object({ dimensions: z.record(z.string(), z.nullable(z.string())), sum: z.optional(z.record(z.string(), num)), max: z.optional(z.record(z.string(), num)) })),
    ),
  );
const Usage = z.object({
  viewer: z.object({
    accounts: z.array(
      z.object({
        w: rows(), dor: rows(), d1: rows(), d1s: rows(), r2: rows(), r2s: rows(),
        kv: rows(), ai: rows(), sfu: rows(), turn: rows(),
        email: z.optional(z.nullable(z.array(z.object({ count: z.number(), dimensions: z.record(z.string(), z.nullable(z.string())) })))),
      }),
    ),
  }),
});
const Periodic = z.object({ viewer: z.object({ accounts: z.array(z.object({ dop: rows() })) }) });

const USAGE_Q = `query($a: string!, $f: Date!, $t: Date!, $s: string!, $db: string!, $b: string!, $kv: string!, $model: string!, $sfu: string!, $mail: string!) { viewer { accounts(filter: { accountTag: $a }) {
  w: workersInvocationsAdaptive(limit: 1000, filter: { date_geq: $f, date_leq: $t, scriptName: $s }) { dimensions { date } sum { requests cpuTimeUs } }
  dor: durableObjectsInvocationsAdaptiveGroups(limit: 2000, filter: { date_geq: $f, date_leq: $t, scriptName: $s }) { dimensions { date namespaceId } sum { requests } }
  d1: d1AnalyticsAdaptiveGroups(limit: 1000, filter: { date_geq: $f, date_leq: $t, databaseId: $db }) { dimensions { date } sum { rowsRead rowsWritten } }
  d1s: d1StorageAdaptiveGroups(limit: 1000, filter: { date_geq: $f, date_leq: $t, databaseId: $db }) { dimensions { date } max { databaseSizeBytes } }
  r2: r2OperationsAdaptiveGroups(limit: 2000, filter: { date_geq: $f, date_leq: $t, bucketName: $b }) { dimensions { date actionType } sum { requests } }
  r2s: r2StorageAdaptiveGroups(limit: 1000, filter: { date_geq: $f, date_leq: $t, bucketName: $b }) { dimensions { date } max { payloadSize } }
  kv: kvOperationsAdaptiveGroups(limit: 1000, filter: { date_geq: $f, date_leq: $t, namespaceId: $kv }) { dimensions { date actionType } sum { requests } }
  ai: aiInferenceAdaptiveGroups(limit: 1000, filter: { date_geq: $f, date_leq: $t, modelId: $model }) { dimensions { date } sum { totalNeurons } }
  sfu: callsUsageAdaptiveGroups(limit: 1000, filter: { date_geq: $f, date_leq: $t, appId: $sfu }) { dimensions { date } sum { egressBytes } }
  turn: callsTurnUsageAdaptiveGroups(limit: 1000, filter: { date_geq: $f, date_leq: $t }) { dimensions { date } sum { egressBytes } }
  email: emailSendingAdaptiveGroups(limit: 1000, filter: { date_geq: $f, date_leq: $t, sendingDomain: $mail }) { count dimensions { date } }
} } }`;
const PERIODIC_Q = `query($a: string!, $f: Date!, $t: Date!, $ns: [string!]) { viewer { accounts(filter: { accountTag: $a }) {
  dop: durableObjectsPeriodicGroups(limit: 2000, filter: { date_geq: $f, date_leq: $t, namespaceId_in: $ns }) { dimensions { date } sum { duration rowsRead rowsWritten } }
} } }`;

/** The part of Env the report reads (a test gives D1 over bun:sqlite). */
type CostsEnv = { DB: StoreDb } & Partial<Pick<Env, "CF_ANALYTICS_TOKEN" | "CF_ACCOUNT_ID" | "REALTIME_SFU_APP_ID" | "OPENROUTER_API_KEY">>;
const cf = <S extends z.ZodMiniType>(env: CostsEnv, query: string, variables: Record<string, unknown>, schema: S) =>
  fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST",
    signal: AbortSignal.timeout(10_000),
    headers: { authorization: `Bearer ${env.CF_ANALYTICS_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
  }).then((r) => readAnalyticsResponse(r, schema));

/** Builds the leaves from per-day units: `add(id, day, units)` sums, then each leaf is priced per day. */
function ledger(days: string[]) {
  const units = new Map<string, number[]>();
  return {
    add(id: string, day: string | null | undefined, n: number | null | undefined) {
      const i = day ? days.indexOf(day) : -1;
      if (i < 0 || !n) return;
      const row = units.get(id) ?? days.map(() => 0);
      row[i] += n;
      units.set(id, row);
    },
    /** known(i): whether day i has numbers at all (Cloudflare failed, or the day is past its retention: null). */
    leaf(id: keyof typeof PRICE, name: string, unit: string, perUnit = 1, known: (i: number) => boolean = () => true): Leaf {
      const u = units.get(id) ?? days.map(() => 0);
      return {
        id, name, unit, price: PRICE[id].label,
        units: u.map((n, i) => (known(i) ? n / perUnit : null)),
        usd: u.map((n, i) => (known(i) ? (n / perUnit) * PRICE[id].usd : null)),
      };
    },
  };
}

// One report per window and isolate at a time: concurrent calls (the app's deco_chat_costs and its page both go through
// GET /api/metrics/costs, its only caller) await the same promise, so a cold cache costs one D1 read, not one per call.
// The first call's waitUntil keeps the read alive if that request ends; a joiner waits at most JOIN_MS, then reads alone.
const inflight = new Map<InfraWindow, Promise<CostsReport>>();
const JOIN_MS = 25_000;

export function costsReport(env: Env, window: InfraWindow, now = Date.now(), waitUntil?: (p: Promise<unknown>) => void): Promise<CostsReport> {
  const running = inflight.get(window);
  if (running) {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const late = new Promise<"late">((resolve) => (timer = setTimeout(() => resolve("late"), JOIN_MS)));
    return Promise.race([running, late])
      .then((r) => (r === "late" ? cachedCosts(env, window, now) : r))
      .finally(() => timer && clearTimeout(timer));
  }
  const p = cachedCosts(env, window, now, waitUntil).finally(() => inflight.delete(window));
  inflight.set(window, p);
  waitUntil?.(p.catch(() => {}));
  return p;
}

const costsTtl = (r: CostsReport) => (r.errors.length ? 60_000 : 600_000);
async function cachedCosts(env: Env, window: InfraWindow, now: number, waitUntil?: (p: Promise<unknown>) => void): Promise<CostsReport> {
  const key = new Request(`https://costs.internal/${window}`);
  const cache = (globalThis as { caches?: { default?: Cache } }).caches?.default;
  const hit = await cache?.match(key);
  if (hit) return (await hit.json()) as CostsReport;
  const result = await sharedReport(env.DB, `costs_${window}`, () => costsFresh(env, window, now), costsTtl, { waitUntil });
  await cache?.put(key, new Response(JSON.stringify(result), { headers: { "cache-control": `max-age=${costsTtl(result) / 1000}` } }));
  return result;
}

type EventDay = { d: number; name: string; n: number; cost: number; minutes: number };
type RouterDay = { d: number; n: number; cost: number };
/** The models' rows per UTC day since `from`: the cost events and call_recorded by event (ordered by day, then name),
 *  and the router. The same numbers as reading events and router_log since `from` (scripts/costs-rollup.test.ts). */
export async function costRows(db: StoreDb, from: number, now: number): Promise<{ ev: EventDay[]; router: RouterDay[] }> {
  const fromDay = Math.floor(from / DAY);
  const [rows, both] = await Promise.all([
    spendRows(db, Object.keys(COST_EVENTS), now),
    db
      .prepare(
        `SELECT CAST(ts / ${DAY} AS INTEGER) AS d, name, count(*) AS n, sum(coalesce(json_extract(dims, '$.cost'), 0)) AS cost,
         sum(coalesce(json_extract(dims, '$.minutes'), 0)) AS minutes, 0 AS kept FROM events WHERE name = '${CALL_RECORDED}' AND ts >= ?1 GROUP BY d
         UNION ALL SELECT day, name, n, cost, minutes, 1 FROM cost_days WHERE name = '${CALL_RECORDED}' AND day >= ?2`,
      )
      .bind(from, fromDay)
      .all<EventDay & { kept: number }>(),
  ]);
  const part = (kept: number) => both.results.filter((r) => r.kept === kept).map(({ kept: _, ...r }): EventDay => r);
  const calls = checked("call_recorded", part(1), part(0), sameCosts(part(1), part(0), (r) => String(r.d)));
  const ev = new Map<string, EventDay>(calls.map((r) => [`${r.d}\u0000${r.name}`, r]));
  const router = new Map<number, RouterDay>();
  for (const r of rows) {
    if (r.day < fromDay) continue;
    if (r.name === ROUTER) {
      const o = router.get(r.day) ?? { d: r.day, n: 0, cost: 0 };
      o.n += r.n;
      o.cost += r.cost;
      router.set(r.day, o);
      continue;
    }
    const k = `${r.day}\u0000${r.name}`;
    const o = ev.get(k) ?? { d: r.day, name: r.name, n: 0, cost: 0, minutes: 0 };
    o.n += r.n;
    o.cost += r.cost;
    ev.set(k, o);
  }
  return {
    ev: [...ev.values()].sort((a, b) => a.d - b.d || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)),
    router: [...router.values()].sort((a, b) => a.d - b.d),
  };
}

/** The report, computed now. `rows` is costRows (a test gives the reads before the rollup, to compare). */
export async function costsFresh(env: CostsEnv, window: InfraWindow, now: number, rows = costRows): Promise<CostsReport> {
  const today = Math.floor(now / DAY) * DAY;
  const from = today - (2 * window - 1) * DAY;
  const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const days = Array.from({ length: 2 * window }, (_, i) => dayOf(from + i * DAY));
  const errors: string[] = [];
  const l = ledger(days);

  // Cloudflare
  let cfOk = false;
  const cfFrom = dayOf(today - 30 * DAY);
  let sfuMonthGb: number | null = null, emailMonth: number | null = null;
  if (!env.CF_ANALYTICS_TOKEN || !env.CF_ACCOUNT_ID) errors.push("Cloudflare: CF_ANALYTICS_TOKEN or CF_ACCOUNT_ID is not set");
  else {
    try {
      const d = (r: { dimensions: Record<string, string | null> }) => r.dimensions.date;
      // Cloudflare answers at most ~32 days per query, so each window is its own pair of calls.
      const half = async (f: string, t: string) => {
        const vars = { a: env.CF_ACCOUNT_ID, f, t, s: SCRIPT, db: D1_ID, b: BUCKET, kv: KV_ID, model: WHISPER_MODEL, sfu: env.REALTIME_SFU_APP_ID ?? "-", mail: EMAIL_DOMAIN };
        const a = (await cf(env, USAGE_Q, vars, Usage)).viewer.accounts[0];
        for (const r of a?.w ?? []) { l.add("workers_requests", d(r), r.sum?.requests); l.add("workers_cpu", d(r), r.sum?.cpuTimeUs); }
        for (const r of a?.dor ?? []) l.add("do_requests", d(r), r.sum?.requests);
        for (const r of a?.d1 ?? []) { l.add("d1_rows_read", d(r), r.sum?.rowsRead); l.add("d1_rows_written", d(r), r.sum?.rowsWritten); }
        for (const r of a?.d1s ?? []) l.add("d1_storage", d(r), r.max?.databaseSizeBytes);
        for (const r of a?.r2 ?? []) {
          const c = r2Class(r.dimensions.actionType ?? "");
          if (c) l.add(c === "a" ? "r2_class_a" : "r2_class_b", d(r), r.sum?.requests);
        }
        for (const r of a?.r2s ?? []) l.add("r2_storage", d(r), r.max?.payloadSize);
        for (const r of a?.kv ?? []) l.add(r.dimensions.actionType === "read" ? "kv_reads" : "kv_writes", d(r), r.sum?.requests);
        for (const r of a?.ai ?? []) l.add("workers_ai", d(r), r.sum?.totalNeurons);
        // TURN is account-wide (no app dimension); deco.chat's calls are the account's only Realtime use today.
        for (const r of [...(a?.sfu ?? []), ...(a?.turn ?? [])]) l.add("sfu_egress", d(r), r.sum?.egressBytes);
        for (const r of a?.email ?? []) l.add("email", d(r), r.count);
        // The Durable Objects' duration and SQLite rows are per namespace: deco.chat's are the ones its Worker invoked.
        const ns = [...new Set((a?.dor ?? []).map((r) => r.dimensions.namespaceId).filter((x): x is string => !!x))];
        if (ns.length) {
          const p = (await cf(env, PERIODIC_Q, { a: env.CF_ACCOUNT_ID, f, t, ns }, Periodic)).viewer.accounts[0];
          for (const r of p?.dop ?? []) {
            l.add("do_duration", d(r), r.sum?.duration);
            l.add("do_rows_read", d(r), r.sum?.rowsRead);
            l.add("do_rows_written", d(r), r.sum?.rowsWritten);
          }
        }
        return a;
      };
      // Cloudflare keeps some datasets 31 days: the window before starts no earlier than that (older days are null).
      const prevFrom = days[0] > cfFrom ? days[0] : cfFrom;
      const [, a] = await Promise.all([prevFrom <= days[window - 1] ? half(prevFrom, days[window - 1]) : null, half(days[window], days.at(-1)!)]);
      cfOk = true;
      // This calendar month, for the allowances (SFU + TURN 1,000 GB, email 3,000), from the 30-day window.
      // ponytail: on the 31st the window misses the month's first day.
      const month = dayOf(now).slice(0, 7);
      const inMonth = (r: { dimensions: Record<string, string | null> }) => (d(r) ?? "").startsWith(month);
      if (window === 30) {
        sfuMonthGb = [...(a?.sfu ?? []), ...(a?.turn ?? [])].filter(inMonth).reduce((n, r) => n + (r.sum?.egressBytes ?? 0), 0) / GB;
        emailMonth = (a?.email ?? []).filter(inMonth).reduce((n, r) => n + r.count, 0);
      }
    } catch (e) {
      errors.push(`Cloudflare: ${reportError(e).slice(0, 300)}`);
    }
  }

  // Models: every event that records its real cost, by event; the hub router from its own log (costRows).
  const { ev, router } = await rows(env.DB, from, now);
  const models = new Map<string, { units: number[]; usd: number[] }>();
  const model = (id: string, d: number, n: number, usd: number) => {
    const i = days.indexOf(dayOf(d * DAY));
    if (i < 0) return;
    const m = models.get(id) ?? { units: days.map(() => 0), usd: days.map(() => 0) };
    m.units[i] += n;
    m.usd[i] += usd;
    models.set(id, m);
  };
  for (const r of ev) {
    model(r.name === "call_recorded" ? "call_summary" : r.name, r.d, r.n, r.cost);
    if (r.name === "call_recorded") l.add("recorder", dayOf(r.d * DAY), r.minutes);
  }
  for (const r of router) model("router", r.d, r.n, r.cost);
  const modelLeaves: Leaf[] = [...models]
    .map(([id, m]) => ({
      id,
      name: id === "router" ? "router do hub" : id === "call_summary" ? "resumo de chamada" : id,
      unit: "chamadas",
      price: id === "router" || COST_EVENTS[id] !== "jev" ? "custo real (OpenRouter)" : "custo real (Jev)",
      units: m.units,
      usd: m.usd,
    }))
    .sort((a, b) => b.usd.reduce((s, v) => s + v, 0) - a.usd.reduce((s, v) => s + v, 0));

  let openrouter: CostsReport["balances"]["openrouter"] = null;
  if (env.OPENROUTER_API_KEY)
    try {
      const r = await fetch("https://openrouter.ai/api/v1/key", { headers: { authorization: `Bearer ${env.OPENROUTER_API_KEY}` }, signal: AbortSignal.timeout(5000) });
      if (r.ok) openrouter = parseSpendKey(await r.json());
    } catch (e) {
      errors.push(`OpenRouter: ${reportError(e).slice(0, 120)}`);
    }

  const c = (i: number) => cfOk && days[i] >= cfFrom;
  const result: CostsReport = {
    window,
    days,
    branches: [
      {
        id: "cloudflare",
        name: "Cloudflare",
        leaves: [
          l.leaf("workers_requests", "Worker · requests", "requests", 1, c),
          l.leaf("workers_cpu", "Worker · CPU", "ms", 1000, c),
          l.leaf("do_requests", "Durable Objects · requests", "requests", 1, c),
          l.leaf("do_duration", "Durable Objects · duração", "GB-s", 1, c),
          l.leaf("do_rows_read", "Durable Objects · linhas lidas", "linhas", 1, c),
          l.leaf("do_rows_written", "Durable Objects · linhas escritas", "linhas", 1, c),
          l.leaf("d1_rows_read", "D1 · linhas lidas", "linhas", 1, c),
          l.leaf("d1_rows_written", "D1 · linhas escritas", "linhas", 1, c),
          l.leaf("d1_storage", "D1 · armazenamento", "GB", GB, c),
          l.leaf("r2_class_a", "R2 · classe A (escritas)", "ops", 1, c),
          l.leaf("r2_class_b", "R2 · classe B (leituras)", "ops", 1, c),
          l.leaf("r2_storage", "R2 · armazenamento", "GB", GB, c),
          l.leaf("kv_reads", "KV · leituras", "ops", 1, c),
          l.leaf("kv_writes", "KV · escritas/listas", "ops", 1, c),
          l.leaf("workers_ai", "Workers AI · Whisper", "neurons", 1, c),
          l.leaf("sfu_egress", "Chamadas · SFU + TURN", "GB", GB, c),
          l.leaf("email", "Email Sending", "emails", 1, c),
          l.leaf("recorder", "Gravador (container)", "min"),
        ],
      },
      { id: "models", name: "Modelos", leaves: modelLeaves },
      {
        id: "fixed",
        name: "Fixos",
        leaves: [{ id: "workers_paid", name: "Workers Paid (base)", unit: "dias", price: "US$ 5 / mês", units: days.map(() => 1), usd: days.map(() => 5 / 30) }],
      },
    ],
    balances: { openrouter, sfu_month_gb: sfuMonthGb, sfu_free_gb: 1000, email_month: emailMonth, email_free: 3000 },
    errors,
    generated_at: new Date(now).toISOString(),
  };
  return result;
}
