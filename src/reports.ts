// deco.chat's own numbers, yesterday vs the 7 days before, as markdown for the MCP tool `metrics` (METRICS_EMAILS only).
// The daily posts are room reminders (reminders/*.md in the growth and product rooms) that tell a Claude to call it.
// - growth: our own D1 events: visitors, pageviews, the funnel, active people, top pages/sources.
// - product: Cloudflare's GraphQL analytics for the Worker `chat` (requests, errors, CPU/wall time, response bytes)
//   and, in the zone CF_ZONE, only the requests to our own host (by kind, bandwidth by route, 5xx). The zone holds
//   other sites too, so the zone-wide daily totals are not used. Needs CF_ANALYTICS_TOKEN (Account Analytics: Read,
//   Zone Analytics: Read, Zone: Read); without it the report says so instead of showing numbers. It also has the
//   message sends as the browsers saw them (D1 `send` events, shared/sendMetrics.ts) and the browser RUM rollup
//   (src/rum.ts: errors, unclean exits, heap, Web Vitals, boot), which need no token.
// Test people (shared/testPeople.ts) are left out. Check: bun scripts/reports-check.ts (formatting only).
import { AiSpend, SendRecord, type GrowthMetrics, type GrowthSegment, type InfraMonitor, type InfraWindow, type SendHealth } from "../shared/schemas";
import { SEND_ALERT, SEND_EVENT, newestSends, sendAlert, sendHealth, sendHours } from "../shared/sendMetrics";
import { fitDims } from "./track";
import { ROUTER, sharedReport, spendRows } from "./aiSpendStore";
import { rumLine } from "./rum";
import { retention, type ActiveDay } from "./analytics";
import { dayOf, growthDays, GROWTH_EVENTS, personKey } from "./growthDays";
import { readD1 } from "./d1Read";
import type { Env } from "./index";
import { publicHost } from "./host";
import { isTestEmail, notTestEmail } from "../shared/testPeople";
import { externalEmail, INTERNAL_ALIASES_SQL, isExternal } from "../shared/internalPeople";
import * as z from "zod/mini";
import { WorkerAnalytics, WorkerDailyAnalytics, KindAnalytics, BytesAnalytics, readAnalyticsResponse, readZoneResponse, parseSpendKey, parseIssueDimensions, reportError } from "./report-analytics";

const DAY = 86_400_000;
const BRT = 3 * 3600_000; // São Paulo, no DST since 2019
const NOT_TEST = notTestEmail("coalesce(user, '')");
const FUNNEL = [
  ["pageview", "visitaram o site"],
  ["login", "fizeram login (e-mail, Google, GitHub ou convite)"],
  ["signup", "criaram conta"],
  ["book_created", "criaram uma sala"],
  ["agent_connected", "conectaram o Claude"],
] as const;

/** [start, end) of "yesterday" in São Paulo, in ms. */
export function yesterday(now = Date.now()) {
  const end = Math.floor((now - BRT) / DAY) * DAY + BRT;
  return { start: end - DAY, end };
}

const pct = (a: number, b: number) => (b ? `${a >= b ? "+" : ""}${Math.round(((a - b) / b) * 100)}%` : "novo");
/** "12 (+20% vs média 10)" against the daily average of the week before. */
export const vs = (n: number, weekTotal: number) => {
  const avg = weekTotal / 7;
  return avg ? `**${n}** (${pct(n, avg)} vs média ${avg < 10 ? avg.toFixed(1) : Math.round(avg)})` : `**${n}**`;
};
export const bytes = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.round(n / 1e3)} KB`);
const day = (ms: number) => new Date(ms - BRT).toISOString().slice(0, 10);

async function counts(env: Env, start: number, end: number) {
  const r = await env.DB.prepare(
    `SELECT name, count(*) AS n, count(DISTINCT coalesce(nullif(visitor, ''), user)) AS v FROM events
     WHERE name IN (${FUNNEL.map(() => "?").join(",")}) AND ts >= ? AND ts < ? AND ${NOT_TEST} GROUP BY name`,
  )
    .bind(...FUNNEL.map((f) => f[0]), start, end)
    .all<{ name: string; n: number; v: number }>();
  const active = await env.DB.prepare(
    `SELECT count(DISTINCT user) AS n FROM events WHERE ts >= ? AND ts < ? AND user != '' AND name != 'login_code_sent' AND ${NOT_TEST}`,
  )
    .bind(start, end)
    .first<{ n: number }>();
  const by = Object.fromEntries(r.results.map((x) => [x.name, x]));
  return { by: (k: string) => by[k] ?? { n: 0, v: 0 }, active: active?.n ?? 0 };
}

export async function growthReport(env: Env, now = Date.now()) {
  const { start, end } = yesterday(now);
  const [y, w] = await Promise.all([counts(env, start, end), counts(env, start - 7 * DAY, start)]);
  const top = async (expr: string, limit: number) =>
    (
      await env.DB.prepare(
        `SELECT ${expr} AS k, count(DISTINCT visitor) AS v FROM events WHERE name = 'pageview' AND ts >= ? AND ts < ? GROUP BY k ORDER BY v DESC LIMIT ${limit}`,
      )
        .bind(start, end)
        .all<{ k: string | null; v: number }>()
    ).results.filter((x): x is { k: string; v: number } => typeof x.k === "string" && x.k.length > 0);
  const [pages, rawRefs] = await Promise.all([top("path", 5), top("json_extract(dims, '$.ref')", 100)]);
  const refs = externalRefs(rawRefs, publicHost(env));
  const pv = y.by("pageview"), pw = w.by("pageview");
  const funnel = FUNNEL.map(([k, label], i) => {
    // pageview and login count distinct people (one visitor logs in more than once); the rest are one-per-person events
    const count = (key: string) => (key === "pageview" || key === "login" ? y.by(key).v : y.by(key).n);
    const n = count(k);
    const prev = i ? count(FUNNEL[i - 1][0]) : 0;
    return `${i + 1}. ${n} ${label}${i && prev ? ` (${Math.round((n / prev) * 100)}%)` : ""}`;
  });
  return [
    `**📈 Growth · ${day(end - 1)}** (ontem, vs média diária dos 7 dias antes)`,
    "",
    `- Visitantes: ${vs(pv.v, pw.v)}`,
    `- Pageviews: ${vs(pv.n, pw.n)}`,
    `- Pessoas ativas (logadas, qualquer ação): ${vs(y.active, w.active)}`,
    `- Contas novas: ${vs(y.by("signup").n, w.by("signup").n)} · salas novas: ${vs(y.by("book_created").n, w.by("book_created").n)}`,
    "",
    "**Funil de ontem**",
    ...funnel,
    pages.length ? `\n**Páginas** ${pages.map((p) => `${p.k} (${p.v})`).join(" · ")}` : "",
    refs.length ? `**De onde vieram** ${refs.map((p) => `${p.k} (${p.v})`).join(" · ")}` : "",
  ]
    .filter((l, i, a) => l !== "" || a[i - 1] !== "")
    .join("\n");
}

/** Who the growth numbers count. since: ms; only people whose account was made from then on (a signup cohort). */
export type GrowthFilter = { segment?: GrowthSegment; since?: number | null };

/** SQL that is true when the person in `column` is in the filter, "1" without one. since is a number, never text. */
export function personFilter(column: string, filter: GrowthFilter = {}) {
  const parts: string[] = [];
  if (filter.segment === "external") parts.push(externalEmail(column));
  if (filter.since != null && Number.isFinite(filter.since))
    parts.push(`${column} IN (SELECT email FROM users WHERE created_at >= ${Math.floor(filter.since)})`);
  return parts.length ? `(${parts.join(" AND ")})` : "1";
}

/**
 * The growth app's numbers (apps/growth.html, deco_chat_growth): per São Paulo day for 2 × window days, the window's
 * funnel, totals, retention and sources. Counts only: no e-mail leaves this function. Test people are left out.
 * With a filter (segment=external, since), each number counts only those people: anonymous rows (visitors before they
 * log in) have no person, so visitors and sources count only the pageviews of signed-in people then.
 */
export async function growthMetrics(env: Env, window: InfraWindow, now = Date.now(), filter: GrowthFilter = {}): Promise<GrowthMetrics> {
  const P = (column: string) => personFilter(column, filter);
  const end = yesterday(now).end + DAY; // the end of today
  const from = end - 2 * window * DAY, start = end - window * DAY;
  const first = dayOf(from), firstOfWindow = dayOf(start);
  // The events come from the stored days (src/growthDays.ts): the retention needs 6 weeks, whatever the window.
  const facts = await growthDays(env, Math.min(first, dayOf(now - 6 * 7 * DAY) - 1), now);
  // The accounts of the cohorts and of `since`, one read.
  const cohorts = now - 6 * 7 * DAY;
  const since = filter.since != null && Number.isFinite(filter.since) ? Math.floor(filter.since) : null;
  const accounts = await readD1(() =>
    env.DB.prepare(`SELECT email, created_at FROM users WHERE created_at >= ?`)
      .bind(Math.min(cohorts, since ?? cohorts))
      .all<{ email: string; created_at: number }>(),
  );
  const signups = await Promise.all(accounts.results.map(async (u) => ({ email: await personKey(u.email), created_at: u.created_at })));
  const cohort = since === null ? null : new Set(signups.filter((u) => u.created_at >= since).map((u) => u.email));
  const aliases = filter.segment === "external" ? new Set((await readD1(() => env.DB.prepare(INTERNAL_ALIASES_SQL).bind().all<{ alias: string }>())).results.map((r) => r.alias)) : null;
  /** personFilter for the people of the stored days; null: an event with no person. */
  const keep = (key: string | null) => (!cohort || (key !== null && cohort.has(key))) && (!aliases || (key !== null && isExternal(key, aliases)));

  const totals = await readD1(() =>
    env.DB.prepare(
      `SELECT
         (SELECT count(*) FROM users WHERE ${notTestEmail("email")} AND ${P("email")}) AS people,
         (SELECT count(*) FROM books WHERE dm IS NULL AND ${P("owner")}) AS rooms,
         (SELECT count(DISTINCT email) FROM agents WHERE seen_at >= ?1 AND ${notTestEmail("email")} AND ${P("email")}) AS agent_people,
         m.app_people, m.cli_people
       FROM (SELECT count(DISTINCT CASE WHEN kind IN ('app', 'herdr', 'herdr-app') THEN email END) AS app_people,
           count(DISTINCT CASE WHEN kind = 'cli' THEN email END) AS cli_people
         FROM machines WHERE seen_at >= ?1 AND ${notTestEmail("email")} AND ${P("email")}) m`,
    )
      .bind(now - 7 * DAY)
      .first<{ people: number; rooms: number; agent_people: number; app_people: number; cli_people: number }>(),
  );
  type Name = (typeof GROWTH_EVENTS)[number];
  const byDay = new Map<number, { n: Partial<Record<Name, number>>; who: Partial<Record<Name, Set<string>>>; agent: number; active: Set<string> }>();
  const people: Partial<Record<Name, Set<string>>> = {};
  const refsBy = new Map<string | number | null, Set<string>>(), utmBy = new Map<string | number | null, Set<string>>();
  const add = <K, V>(map: Map<K, Set<V>>, key: K, value: V | null) => {
    const set = map.get(key) ?? new Set<V>();
    if (value !== null) set.add(value);
    map.set(key, set);
  };
  const seen: ActiveDay[] = [];
  for (const f of facts) {
    const kept = f.users.map(keep), test = f.users.map(isTestEmail), nobody = keep(null);
    const day = { n: {}, who: {}, agent: 0, active: new Set() } as NonNullable<ReturnType<typeof byDay.get>>;
    byDay.set(f.d, day);
    for (const [u, ts] of f.active) {
      if (!kept[u]) continue;
      seen.push({ user: f.users[u]!, d: f.d, ts });
      if (!test[u]) day.active.add(f.users[u]!);
    }
    for (const [e, u, v, ref, utm, n, agent] of f.rows) {
      if (!(u < 0 ? nobody : kept[u])) continue;
      const name = GROWTH_EVENTS[e]!;
      const user = f.users[u] ?? null, visitor = f.visitors[v] ?? null;
      if (name === "pageview" && f.d >= firstOfWindow) {
        add(refsBy, f.texts[ref] ?? null, visitor);
        if (utm >= 0) add(utmBy, f.texts[utm]!, visitor);
      }
      if (u >= 0 && test[u]) continue;
      day.n[name] = (day.n[name] ?? 0) + n;
      if (name === "message") day.agent += agent;
      const who = visitor || user;
      if (who !== null) (day.who[name] ??= new Set()).add(who);
      if (user && f.d >= firstOfWindow) (people[name] ??= new Set()).add(user);
    }
  }
  /** The largest groups. For the same v, the order that D1 gave to ORDER BY v DESC: the last k first, NULL at the end. */
  const most = (by: typeof refsBy, limit: number) =>
    [...by]
      .map(([k, set]) => ({ k, v: set.size }))
      .sort((a, b) => b.v - a.v || (a.k === b.k ? 0 : b.k === null || (a.k !== null && a.k > b.k) ? -1 : 1))
      .slice(0, limit)
      .filter((x): x is { k: string; v: number } => typeof x.k === "string" && x.k.length > 0);
  const ret = await retention(env, P, now, { active: seen, signups: signups.filter((u) => u.created_at >= cohorts && keep(u.email)) });
  const days = Array.from({ length: 2 * window }, (_, i) => {
    const d = first + i;
    const x = byDay.get(d);
    const n = (name: Name) => x?.n[name] ?? 0;
    return {
      day: new Date(d * DAY).toISOString().slice(0, 10),
      visitors: x?.who.pageview?.size ?? 0,
      pageviews: n("pageview"),
      logins: x?.who.login?.size ?? 0,
      signups: n("signup"),
      rooms: n("book_created"),
      agents_connected: n("agent_connected"),
      active: x?.active.size ?? 0,
      messages: n("message"),
      agent_messages: x?.agent ?? 0,
      invites: n("invite_sent"),
    };
  });
  const recent = days.slice(window);
  // Visitors: the sum of each day's visitors (the visitor id changes every day, so a window has no distinct count).
  const visitors = recent.reduce((n, x) => n + x.visitors, 0);
  const refs = externalRefs(most(refsBy, 200), publicHost(env));
  return {
    window,
    segment: filter.segment ?? "all",
    since: filter.since != null ? new Date(filter.since).toISOString().slice(0, 10) : null,
    days,
    totals: {
      people: totals?.people ?? 0,
      rooms: totals?.rooms ?? 0,
      agent_people_7d: totals?.agent_people ?? 0,
      app_people_7d: totals?.app_people ?? 0,
      cli_people_7d: totals?.cli_people ?? 0,
    },
    funnel: FUNNEL.map(([k]) => ({
      step: k,
      n: k === "pageview" ? visitors : (people[k]?.size ?? 0),
    })),
    retention: { last_week: ret.lastWeek, this_week: ret.thisWeek, back: ret.back, rate: ret.rate, cohorts: ret.cohorts },
    sources: refs.map((r) => ({ host: r.k, visitors: r.v })),
    utm: most(utmBy, 10).map((x) => ({ source: x.k, visitors: x.v })),
    generated_at: new Date(now).toISOString(),
  };
}

// The events come from the stored days (src/growthDays.ts), and the result is stored too, for 10 minutes per window,
// segment and since, computed by one isolate at a time (sharedReport). A stale result is served at once while it is
// computed again. Before the stored days, each computation read every event of 10 weeks, and D1 answered "overloaded"
// (2026-12-21, 22, 28 and 30).
// The first call's waitUntil keeps the read alive if that request ends; a joiner waits at most JOIN_MS, then asks
// sharedReport, which waits for the isolate that computes and fails after WAIT_MS (as costsReport, src/costs.ts).
const growthInflight = new Map<string, Promise<GrowthMetrics>>();
const JOIN_MS = 25_000;
export function sharedGrowth(env: Env, window: InfraWindow, filter: GrowthFilter = {}, waitUntil?: (p: Promise<unknown>) => void): Promise<GrowthMetrics> {
  const since = filter.since != null && Number.isFinite(filter.since) ? Math.floor(filter.since) : "";
  const key = `growth_${window}_${filter.segment ?? "all"}_${since}`;
  const report = () => sharedReport(env.DB, key, () => growthMetrics(env, window, Date.now(), filter), () => 600_000, { waitUntil });
  return joinRead(growthInflight, key, report, waitUntil);
}

/** One read per key in this isolate: the first call's waitUntil keeps it alive, a joiner waits at most JOIN_MS. */
export function joinRead<T>(inflight: Map<string, Promise<T>>, key: string, report: () => Promise<T>, waitUntil?: (p: Promise<unknown>) => void): Promise<T> {
  const running = inflight.get(key);
  if (running) {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const late = new Promise<"late">((resolve) => (timer = setTimeout(() => resolve("late"), JOIN_MS)));
    return Promise.race([running, late])
      .then((r) => (r === "late" ? report() : r))
      .finally(() => timer && clearTimeout(timer));
  }
  const p = report().finally(() => inflight.delete(key));
  inflight.set(key, p);
  waitUntil?.(p.catch(() => {}));
  return p;
}

/** Referrers folded to their host, our own pages left out (that's navigation, not a source). */
export function externalRefs(rows: { k: string; v: number }[], own = "") {
  const by = new Map<string, number>();
  for (const r of rows) {
    let host = "";
    try { host = new URL(r.k).hostname.replace(/^www\./, ""); } catch { continue; }
    if (!host || host === own || /^127\.0\.0\.1$|^localhost$/.test(host)) continue;
    by.set(host, (by.get(host) ?? 0) + r.v);
  }
  return [...by].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => ({ k, v }));
}

async function cfQuery<S extends z.ZodMiniType>(env: Env, query: string, variables: Record<string, unknown>, schema: S): Promise<z.output<S>> {
  const r = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST",
    headers: { authorization: `Bearer ${env.CF_ANALYTICS_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  return readAnalyticsResponse(r, schema);
}

// The Worker's name in wrangler.jsonc.
const WORKER = "chat";
const WORKER_Q = `query($acc: string!, $script: string!, $from: Time!, $to: Time!) { viewer { accounts(filter: { accountTag: $acc }) {
  workersInvocationsAdaptive(limit: 10, filter: { scriptName: $script, datetime_geq: $from, datetime_lt: $to }) {
    dimensions { status } sum { requests errors subrequests responseBodySize } quantiles { cpuTimeP50 cpuTimeP99 wallTimeP50 wallTimeP99 } } } } }`;

/** Failures agents reported themselves (MCP report_issue): yesterday vs the week before by kind, then the latest texts.
 *  dims parsed here, not with json_extract: a `what` cut mid-emoji is JSON SQLite refuses (D1 "malformed JSON"). */
async function issuesLine(env: Env, start: number, end: number) {
  const r = await env.DB.prepare(`SELECT ts, dims FROM events WHERE name = 'agent_issue' AND ts >= ? AND ts < ? AND ${NOT_TEST} ORDER BY ts DESC LIMIT 500`)
    .bind(start - 7 * DAY, Date.now())
    .all<{ ts: number; dims: string }>();
  const rows = r.results.map((x) => {
    const d = parseIssueDimensions(x.dims);
    return { ts: x.ts, kind: d.kind || "other", model: d.model, what: d.what ?? "" };
  });
  const y = rows.filter((x) => x.ts >= start && x.ts < end);
  const w = rows.filter((x) => x.ts < start);
  const kinds = Object.entries(y.reduce<Record<string, number>>((m, x) => ((m[x.kind] = (m[x.kind] ?? 0) + 1), m), {})).map(([k, n]) => `${k} ${n}`).join(", ");
  // The latest ones (7 days up to now), so they can be read and turned into work: the text is the Claude's own, secret-filtered.
  const items = rows
    .filter((x) => x.ts >= end - 7 * DAY)
    .slice(0, 10)
    .map((x) => `\n  - ${day(x.ts)} · ${x.kind}${x.model ? ` · ${x.model}` : ""}: ${x.what.replace(/\s+/g, " ").slice(0, 220)}`)
    .join("");
  return `- Falhas reportadas pelos Claudes (\`report_issue\`): ${vs(y.length, w.length)}${kinds ? ` · ${kinds}` : ""}${items}`;
}

/** Claudes stuck in the terminal (permission, question, plan) that asked in the room, and how many the room answered. */
async function unblockLine(env: Env, start: number, end: number) {
  const r = await env.DB.prepare(`SELECT name, count(*) AS n FROM events WHERE name IN ('terminal_ask', 'terminal_answered') AND ts >= ? AND ts < ? AND ${NOT_TEST} GROUP BY name`).bind(start, end).all<{ name: string; n: number }>();
  const n = (k: string) => r.results.find((x) => x.name === k)?.n ?? 0;
  return n("terminal_ask") ? `\n- Travas do terminal levadas pra sala (permissão, pergunta, plano): **${n("terminal_ask")}**, resolvidas pela sala ${n("terminal_answered")}; o resto caiu no terminal` : "";
}

/** Opening a room (the WS state): how many, average size, and the fattest one with its biggest fields. A light socket
 *  (lite) sends only hello: its opens count, its bytes not; its state goes over HTTP (room_state, compressed). */
async function wsStateLine(env: Env, start: number, end: number) {
  const r = await env.DB.prepare(`SELECT count(*) AS n, avg(CASE WHEN json_extract(dims, '$.lite') IS NULL THEN json_extract(dims, '$.bytes') END) AS avg, max(json_extract(dims, '$.bytes')) AS mx FROM events WHERE name = 'ws_state' AND ts >= ? AND ts < ?`).bind(start, end).first<{ n: number; avg: number | null; mx: number }>();
  if (!r?.n) return "";
  const http = await env.DB.prepare(`SELECT count(*) AS n, avg(json_extract(dims, '$.bytes')) AS avg, avg(json_extract(dims, '$.ms')) AS ms FROM events WHERE name = 'room_state' AND ts >= ? AND ts < ?`).bind(start, end).first<{ n: number; avg: number; ms: number }>();
  const httpLine = http?.n ? `\n  - Pelo HTTP (GET /room, comprimido): ${http.n}×, média ${bytes(http.avg)} antes da compressão, ${Math.round(http.ms)} ms` : "";
  const big = await env.DB.prepare(`SELECT json_extract(dims, '$.book') AS book, json_extract(dims, '$.top') AS top, json_extract(dims, '$.msgs') AS msgs FROM events WHERE name = 'ws_state' AND ts >= ? AND ts < ? ORDER BY json_extract(dims, '$.bytes') DESC LIMIT 1`).bind(start, end).first<{ book: string; top: string; msgs: string | null }>();
  const push = await env.DB.prepare(`SELECT json_extract(dims, '$.t') AS t, count(*) AS n, sum(json_extract(dims, '$.bytes')) AS b FROM events WHERE name = 'ws_push' AND ts >= ? AND ts < ? GROUP BY t ORDER BY b DESC LIMIT 4`).bind(start, end).all<{ t: string; n: number; b: number }>();
  const pushes = push.results.map((x) => `${x.t} ${bytes(x.b)} (${x.n}×)`).join(" · ");
  // Who opens rooms that often (a phone reconnecting on every wake, a tab left open across deploys…): name only.
  const who = await env.DB.prepare(`SELECT user, count(*) AS n, sum(json_extract(dims, '$.bytes')) AS b FROM events WHERE name = 'ws_state' AND ts >= ? AND ts < ? GROUP BY user ORDER BY n DESC LIMIT 3`).bind(start, end).all<{ user: string; n: number; b: number }>();
  const people = who.results.map((x) => `${(x.user ?? "?").split("@")[0]} ${x.n}× (${bytes(x.b)})`).join(" · ");
  // Reconnects by the close code of the socket they replace (rc): 1006 = dropped without a close (network/sleep), 1001 = going away (deploy/tab), none = a fresh open.
  const rcs = await env.DB.prepare(`SELECT coalesce(json_extract(dims, '$.rc'), '-') AS rc, count(*) AS n FROM events WHERE name = 'ws_state' AND ts >= ? AND ts < ? GROUP BY rc ORDER BY n DESC LIMIT 6`).bind(start, end).all<{ rc: string; n: number }>();
  const rcLine = rcs.results.map((x) => `${x.rc === "-" ? "abertura" : `rc ${x.rc}`} ${x.n}×`).join(" · ");
  // Book.sendTo groups sends by UTC hour. Count finished hours by send time, with ts as the indexed receipt bound.
  const hour = 3_600_000;
  const endHour = Math.floor(end / hour);
  const firstHour = endHour - 24;
  const wire = await env.DB.prepare(
    `SELECT json_extract(dims, '$.t') AS t, sum(json_extract(dims, '$.n')) AS n, sum(json_extract(dims, '$.bytes')) AS b
     FROM events WHERE name = 'ws_bytes' AND ts >= ? AND ts < ?
       AND json_extract(dims, '$.h') >= ? AND json_extract(dims, '$.h') < ?
     GROUP BY t ORDER BY b DESC LIMIT 6`,
  ).bind(firstHour * hour, end, firstHour, endHour).all<{ t: string; n: number; b: number }>();
  const wireLine = wire.results.map((x) => {
    const avg = Math.round(x.b / Math.max(1, x.n));
    return `${x.t} ${x.b.toLocaleString("pt-BR")} (${x.n}×, ${avg.toLocaleString("pt-BR")} cada)`;
  }).join(" · ");
  return `\n- Abrir sala (estado do WS, últimas 24h): **${r.n}×**, média ${bytes(r.avg ?? 0)}, maior ${bytes(r.mx)} (sala ${big?.book}: ${big?.top}${big?.msgs ? `; messages: ${big.msgs}` : ""})${httpLine}${people ? `\n  - Quem mais abriu: ${people}` : ""}${rcLine ? `\n  - Reconexões pelo código do socket anterior: ${rcLine}` : ""}${pushes ? `\n- Empurrões grandes pelo WS (≥20 KB): ${pushes}` : ""}${wireLine ? `\n- Sockets das salas nas últimas 24 horas UTC completas de envio (agregados recebidos em unidades UTF-16 do JSON) · ${wireLine}` : ""}`;
}

/** The Claudes' tool calls (agent_call) by tool and client: what the /mcp requests are. */
async function agentCallLine(env: Env, start: number, end: number) {
  const r = await env.DB.prepare(`SELECT json_extract(dims, '$.tool') AS tool, json_extract(dims, '$.client') AS client, count(*) AS n FROM events WHERE name = 'agent_call' AND ts >= ? AND ts < ? GROUP BY tool, client ORDER BY n DESC LIMIT 6`).bind(start, end).all<{ tool: string; client: string; n: number }>();
  const total = await env.DB.prepare(`SELECT count(*) AS n FROM events WHERE name = 'agent_call' AND ts >= ? AND ts < ?`).bind(start, end).first<{ n: number }>();
  // Over the per-person /mcp cap (src/agent.ts MCP_LIMIT): rows are at most one a minute per person and isolate, so the
  // distinct minutes are what counts; per person, tool and CLI version, so the runaway client is named.
  const limited = await env.DB.prepare(`SELECT user, json_extract(dims, '$.tool') AS tool, json_extract(dims, '$.cli') AS cli, count(DISTINCT ts / 60000) AS n FROM events WHERE name = 'mcp_limited' AND ts >= ? AND ts < ? AND ${NOT_TEST} GROUP BY user, tool, cli ORDER BY n DESC LIMIT 5`).bind(start, end).all<{ user: string; tool: string | null; cli: string | null; n: number }>();
  const cap = limited.results.length ? `\n- Acima do limite de /mcp (minutos limitados): ${limited.results.map((x) => `${(x.user ?? "?").split("@")[0]} ${x.n} min (${x.tool || "?"}, CLI ${x.cli || "?"})`).join(" · ")}` : "";
  if (!total?.n) return cap;
  return `\n- Chamadas de tool dos Claudes (últimas 24h, sem as escutas wait_for_messages/claude_rooms): **${total.n}** · ${r.results.map((x) => `${x.tool}/${x.client || "?"} ${x.n}`).join(" · ")}${cap}`;
}

/** Message sends as the browsers saw them (shared/sendMetrics.ts), the last 24 hours: the share that went wrong by
 *  phase, p50 / p95 per phase, and the worst hour. */
export async function sendsLine(env: Env, now: number) {
  const rows = await sendRows(env, now - DAY, now);
  const all = sendHealth(newestSends(rows).map((r) => r.rec), new Date(now - DAY).toISOString());
  if (!all.sends) return "";
  const share = (n: number) => `${n} (${((n / all.sends) * 100).toFixed(1)}%)`;
  const q = (x: SendHealth["rpc_ms"]) => `${x.p50 ?? "?"} / ${x.p95 ?? "?"} ms`;
  const worst = sendHours(rows, now)
    .filter((h) => h.sends >= SEND_ALERT.minSends)
    .sort((a, b) => (b.bad_pct ?? 0) - (a.bad_pct ?? 0))[0];
  return `\n- Envios de mensagem vistos pelo navegador (últimas 24h): **${all.sends}**, com problema **${all.bad_pct}%**` +
    `\n  - Comando sem resposta: ${share(all.no_answer)} · respondeu mas a cópia não chegou em 10 s: ${share(all.no_confirm)} · reenviados: ${share(all.retried)} · recusados pela sala: ${all.refused}` +
    `\n  - p50 / p95: comando ${q(all.rpc_ms)} · resposta → cópia ${q(all.copy_ms)} · envio → cópia ${q(all.confirm_ms)}` +
    (worst ? `\n  - Pior hora: ${worst.from.slice(11, 16)} UTC, ${worst.bad_pct}% de ${worst.sends}` : "");
}

export async function productReport(env: Env, now = Date.now()) {
  const { start, end } = yesterday(now);
  const head = `**⚙️ Produto · ${day(end - 1)}** (ontem, vs média diária dos 7 dias antes)\n\n${await issuesLine(env, start, end).catch((e: unknown) => `- Falhas reportadas pelos Claudes: não consegui ler (${reportError(e).slice(0, 160)})`)}${await sendsLine(env, now).catch((e: unknown) => `\n- Envios de mensagem: não consegui ler (${reportError(e).slice(0, 160)})`)}${await rumLine(env, now).catch((e: unknown) => `\n- Navegador (RUM): não consegui ler (${reportError(e).slice(0, 160)})`)}${await unblockLine(env, start, end).catch(() => "")}${await wsStateLine(env, now - DAY, now).catch(() => "")}${await agentCallLine(env, now - DAY, now).catch(() => "")}`;
  if (!env.CF_ANALYTICS_TOKEN) return `${head}\n\nSem números da Cloudflare ainda: falta o token de analytics (secret \`CF_ANALYTICS_TOKEN\`, leitura de analytics da conta e da zona ${env.CF_ZONE || "decocms.com"}).`;
  try {
    const iso = (ms: number) => new Date(ms).toISOString();
    const worker = async (from: number, to: number) => {
      const rows = (await cfQuery(env, WORKER_Q, { acc: env.CF_ACCOUNT_ID, script: WORKER, from: iso(from), to: iso(to) }, WorkerAnalytics)).viewer.accounts[0]?.workersInvocationsAdaptive ?? [];
      const sum = (k: "requests" | "errors" | "subrequests" | "responseBodySize") => rows.reduce((t, r) => t + (r.sum[k] ?? 0), 0);
      // Quantiles come per row (status, etc.); the busiest row stands for the day.
      const q = [...rows].sort((a, b) => (b.sum.requests ?? 0) - (a.sum.requests ?? 0))[0]?.quantiles;
      // Errors by invocation status: a socket or long-poll the client dropped (clientDisconnected) is not a bug.
      const byStatus = rows.filter((r) => r.sum.errors).sort((a, b) => (b.sum.errors ?? 0) - (a.sum.errors ?? 0)).map((r) => `${r.dimensions?.status ?? "?"} ${r.sum.errors}`).join(" · ");
      return { requests: sum("requests"), errors: sum("errors"), sub: sum("subrequests"), body: sum("responseBodySize"), q, byStatus };
    };
    const [wy, ww] = await Promise.all([worker(start, end), worker(start - 7 * DAY, start)]);
    let zone = "";
    const zid = await zoneId(env);
    if (zid) {
      const host = publicHost(env);
      zone = `\n\n**${host}** (na zona ${env.CF_ZONE || "decocms.com"}, só este host)\n`;
      zone += await kindLines(env, zid, host, start, end, now).catch((e: unknown) => `\n\n(requests por tipo indisponíveis: ${reportError(e).slice(0, 120)})`);
      zone += await bytesLines(env, zid, host, start, end).catch((e: unknown) => `\n\n(banda por rota indisponível: ${reportError(e).slice(0, 120)})`);
    }
    const errRate = wy.requests ? ((wy.errors / wy.requests) * 100).toFixed(2) : "0";
    return [
      head,
      "",
      `**Worker ${WORKER}**`,
      `- Requests: ${vs(wy.requests, ww.requests)}`,
      `- Erros: ${vs(wy.errors, ww.errors)} (${errRate}% dos requests)${wy.byStatus ? ` · ${wy.byStatus}` : ""}`,
      `- Tempo de parede p50 / p99: **${ms(wy.q?.wallTimeP50)} / ${ms(wy.q?.wallTimeP99)}** · CPU p50 / p99: ${ms(wy.q?.cpuTimeP50)} / ${ms(wy.q?.cpuTimeP99)}`,
      `- Resposta enviada: **${bytes(wy.body)}** (média ${bytes(ww.body / 7)}) · subrequests ${wy.sub}`,
      zone,
    ].join("\n");
  } catch (e) {
    return `${head}\n\nNão consegui ler a Cloudflare: ${reportError(e).slice(0, 300)}`;
  }
}
// Requests by kind in a window (zone, adaptive): the Claudes' MCP (/mcp: long-polls and tool calls), the app's API and
// sockets, and everything else (pages, assets). Per hour, so yesterday and the last hour compare.
const KIND_Q = `query($zone: string!, $host: string!, $from: Time!, $to: Time!) { viewer { zones(filter: { zoneTag: $zone }) {
  all: httpRequestsAdaptiveGroups(limit: 1, filter: { datetime_geq: $from, datetime_lt: $to, clientRequestHTTPHost: $host }) { count }
  mcp: httpRequestsAdaptiveGroups(limit: 1, filter: { datetime_geq: $from, datetime_lt: $to, clientRequestHTTPHost: $host, clientRequestPath: "/mcp" }) { count }
  api: httpRequestsAdaptiveGroups(limit: 1, filter: { datetime_geq: $from, datetime_lt: $to, clientRequestHTTPHost: $host, clientRequestPath_like: "/api/%" }) { count }
  ws: httpRequestsAdaptiveGroups(limit: 1, filter: { datetime_geq: $from, datetime_lt: $to, clientRequestHTTPHost: $host, clientRequestPath_like: "/ws%" }) { count } } } }`;
async function kinds(env: Env, zone: string, host: string, from: number, to: number) {
  const z = (await cfQuery(env, KIND_Q, { zone, host, from: new Date(from).toISOString(), to: new Date(to).toISOString() }, KindAnalytics)).viewer.zones[0];
  const n = (k: "all" | "mcp" | "api" | "ws") => z?.[k][0]?.count ?? 0;
  const h = (to - from) / 3600_000;
  const per = (x: number) => Math.round(x / h);
  return { mcp: per(n("mcp")), app: per(n("api") + n("ws")), other: per(n("all") - n("mcp") - n("api") - n("ws")) };
}
async function kindLines(env: Env, zone: string, host: string, start: number, end: number, now: number) {
  const [y, last] = await Promise.all([kinds(env, zone, host, start, end), kinds(env, zone, host, now - 3600_000, now)]);
  const row = (k: { mcp: number; app: number; other: number }) => `Claudes (/mcp) **${k.mcp}** · app (/api, /ws) ${k.app} · páginas e o resto ${k.other}`;
  return ["", "**Requests por hora, por tipo**", `- Ontem (média): ${row(y)}`, `- Última hora: ${row(last)}`].join("\n");
}
// Where the bandwidth went: yesterday's paths by bytes sent (ids folded into :id), plus content types, so a spike
// arrives with its origin instead of a guess.
// requestSource "eyeball" = real visitors and Claudes. The Workers' own Cache API calls also land in the zone's
// analytics (the site's /__deco_cache/*, the cached OAuth client metadata of claude.ai), and a cache miss there reads
// as a 504: Nov 2026's report listed 49 of those as errors.
const BYTES_Q = `query($zone: string!, $host: string!, $from: Time!, $to: Time!) { viewer { zones(filter: { zoneTag: $zone }) {
  paths: httpRequestsAdaptiveGroups(limit: 300, orderBy: [sum_edgeResponseBytes_DESC], filter: { datetime_geq: $from, datetime_lt: $to, clientRequestHTTPHost: $host, requestSource: "eyeball" }) { count sum { edgeResponseBytes } dimensions { clientRequestPath } }
  types: httpRequestsAdaptiveGroups(limit: 6, orderBy: [sum_edgeResponseBytes_DESC], filter: { datetime_geq: $from, datetime_lt: $to, clientRequestHTTPHost: $host, requestSource: "eyeball" }) { count sum { edgeResponseBytes } dimensions { edgeResponseContentTypeName } }
  errs: httpRequestsAdaptiveGroups(limit: 50, orderBy: [count_DESC], filter: { datetime_geq: $from, datetime_lt: $to, clientRequestHTTPHost: $host, edgeResponseStatus_geq: 500, requestSource: "eyeball" }) { count dimensions { clientRequestPath edgeResponseStatus } } } } }`;
export const foldPath = (p: string) => p.replace(/\/[0-9a-f]{8,}(?=\/|$)/gi, "/:id").replace(/\/avatar\/[^/]+/, "/avatar/:email").replace(/\/upload\/[^/]+/, "/upload/:token");
async function bytesLines(env: Env, zone: string, host: string, from: number, to: number) {
  const z = (await cfQuery(env, BYTES_Q, { zone, host, from: new Date(from).toISOString(), to: new Date(to).toISOString() }, BytesAnalytics)).viewer.zones[0];
  const by = new Map<string, { b: number; n: number }>();
  for (const r of z?.paths ?? []) {
    const k = foldPath(r.dimensions.clientRequestPath);
    const o = by.get(k) ?? { b: 0, n: 0 };
    o.b += r.sum.edgeResponseBytes; o.n += r.count; by.set(k, o);
  }
  const top = [...by].sort((a, b) => b[1].b - a[1].b).slice(0, 8);
  const types = (z?.types ?? []).map((r) => `${r.dimensions.edgeResponseContentTypeName || "?"} ${bytes(r.sum.edgeResponseBytes)}`).join(" · ");
  const errs = new Map<string, number>();
  for (const r of z?.errs ?? []) { const k = `${r.dimensions.edgeResponseStatus} ${foldPath(r.dimensions.clientRequestPath)}`; errs.set(k, (errs.get(k) ?? 0) + r.count); }
  const errTop = [...errs].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, n]) => `\`${k}\` ${n}`).join(" · ");
  return ["", "", "**Banda por rota** (ontem, top 8)", ...top.map(([k, o]) => `- \`${k}\` **${bytes(o.b)}** · ${o.n} req · ${bytes(o.b / o.n)} cada`), `- Por tipo: ${types}`, `- 5xx por rota: ${errTop || "nenhum"}`].join("\n");
}
// Quantiles come in microseconds.
const ms = (us?: number | null) => (us == null ? "?" : us >= 1e6 ? `${(us / 1e6).toFixed(1)}s` : `${Math.round(us / 1000)}ms`);

async function zoneId(env: Env) {
  const r = await fetch(`https://api.cloudflare.com/client/v4/zones?name=${encodeURIComponent(env.CF_ZONE || "decocms.com")}`, { headers: { authorization: `Bearer ${env.CF_ANALYTICS_TOKEN}` } });
  return readZoneResponse(r);
}

// What deco.chat spent on models (Gui, room #1965): every model call that records its cost in D1 events (by event and
// model), the hub router's own log, and OpenRouter's word for the whole key (it also covers calls that don't record a
// cost, like creating a room in one step). Jev is billed through OpenRouter too, on input only.
export const COST_EVENTS: Record<string, "jev" | "llm"> = {
  grade: "jev",
  waits: "jev",
  embed_check: "jev",
  suggest_check: "jev",
  classify: "llm",
  home_route: "llm",
  reminder_parse: "llm",
  mention_mail: "llm",
  mention_mail_preview: "llm",
  // The model arena's shadow trials (src/arena.ts): a challenger's answer and Jev's verdict, together.
  arena: "llm",
  // ai_run (the old @vibe chat, removed Nov 2026) is left out; its rows go after EVENTS_KEEP_DAYS like the others.
};
// The AI spend (room app apps/gastos-ia.html, MCP ai_spend). It read every cost event of all time with json_extract and
// all of router_log (~300k rows and ~1.6 s of D1 time per run on 2026-12-20), enough to push D1 into "overloaded" when
// a few isolates read it at once. Now (src/aiSpendStore.ts) it reads a rollup per UTC day and the rows since its end,
// and the result is stored in D1 for 10 minutes and recomputed by one isolate at a time (a lease). In front of that:
// one read per isolate at a time, and the colo's Cache API.
const spendInflight = new Map<string, Promise<AiSpend>>();
const spendTtl = (env: Env, r: AiSpend) =>
  // A failed OpenRouter read (openrouter_key null) is kept briefly, as infraMonitor keeps a Cloudflare failure.
  env.OPENROUTER_API_KEY && !r.openrouter_key ? 60_000 : 600_000;
export function aiSpend(env: Env, waitUntil?: (p: Promise<unknown>) => void): Promise<AiSpend> {
  const running = spendInflight.get("v2");
  if (running) return running;
  const p = cachedSpend(env, waitUntil).finally(() => spendInflight.delete("v2"));
  spendInflight.set("v2", p);
  return p;
}
async function cachedSpend(env: Env, waitUntil?: (p: Promise<unknown>) => void): Promise<AiSpend> {
  const key = new Request("https://ai-spend.internal/v2");
  const cache = (globalThis as { caches?: { default?: Cache } }).caches?.default;
  const hit = await cache?.match(key);
  if (hit) return (await hit.json()) as AiSpend;
  const result = await sharedReport(env.DB, "ai_spend", () => aiSpendFresh(env, Date.now()), (r) => spendTtl(env, r), { waitUntil });
  await cache?.put(key, new Response(JSON.stringify(result), { headers: { "cache-control": `max-age=${spendTtl(env, result) / 1000}` } }));
  return result;
}
async function aiSpendFresh(env: Env, now: number): Promise<AiSpend> {
  const names = Object.keys(COST_EVENTS);
  const rows = await spendRows(env.DB, names, now);
  // The last 30 UTC days, today included (today so far).
  const today = Math.floor(now / DAY);
  const first = today - 29;
  const days = Array.from({ length: 30 }, (_, d) => ({ day: new Date((first + d) * DAY).toISOString().slice(0, 10), jev: 0, llm: 0, router: 0 }));
  const kind = (name: string) => COST_EVENTS[name] ?? "llm";
  const byEvent = new Map<string, { name: string; model: string; n: number; cost: number; first: number | null }>();
  const routerByArm = new Map<string, AiSpend["router"][number]>();
  for (const r of rows) {
    const day = r.day >= first ? days[r.day - first] : undefined;
    if (r.name === ROUTER) {
      const arm = routerByArm.get(r.k) ?? { arm: r.k, n: 0, cost: 0 };
      arm.n += r.n;
      arm.cost += r.cost;
      routerByArm.set(r.k, arm);
      if (day) day.router += r.cost;
      continue;
    }
    const k = `${r.name}\u0000${r.k}`;
    const e = byEvent.get(k) ?? { name: r.name, model: r.k, n: 0, cost: 0, first: null };
    e.n += r.n;
    e.cost += r.cost;
    if (r.first != null) e.first = e.first == null ? r.first : Math.min(e.first, r.first);
    byEvent.set(k, e);
    if (day) day[kind(r.name)] += r.cost;
  }
  const events = [...byEvent.values()].sort((a, b) => b.cost - a.cost);
  const routerArms = [...routerByArm.values()].sort((a, b) => (a.arm < b.arm ? -1 : a.arm > b.arm ? 1 : 0));
  let key: { usage: number; limit: number | null; daily: number | null; weekly: number | null; monthly: number | null } | null = null;
  try {
    const r = await fetch("https://openrouter.ai/api/v1/key", { headers: { authorization: `Bearer ${env.OPENROUTER_API_KEY}` }, signal: AbortSignal.timeout(5000) });
    if (r.ok) key = parseSpendKey(await r.json());
  } catch {}
  const routerTotal = routerArms.reduce((s, r) => s + r.cost, 0);
  const total = (k: "jev" | "llm") => events.filter((r) => kind(r.name) === k).reduce((s, r) => s + r.cost, 0);
  const firsts = events.flatMap((r) => (r.first == null ? [] : [r.first]));
  return AiSpend.parse({
    recorded: { jev: total("jev"), llm: total("llm"), router: routerTotal, since: firsts.length ? new Date(Math.min(...firsts)).toISOString() : null },
    by_event: events.map((r) => ({ event: r.name, kind: kind(r.name), model: r.model || (kind(r.name) === "jev" ? "jev" : ""), calls: r.n, cost: r.cost })),
    router: routerArms,
    days,
    openrouter_key: key,
    note: "recorded = the calls that log their cost in deco.chat's events; openrouter_key = OpenRouter's own total for the key (everything billed on it, including calls that don't log a cost).",
  });
}

// The infra monitor (room app apps/infra-monitor.html, Gui #4208): the Worker per UTC day from Cloudflare (1 GraphQL
// call) and the site's visitors from D1 (1 query), for this window and the one before. Shared and costly-ish, so it is
// cached for 10 minutes per window; a Cloudflare failure is cached too (briefly, same key) and says so in worker_error.
const DAILY_Q = `query($acc: string!, $script: string!, $from: Date!, $to: Date!) { viewer { accounts(filter: { accountTag: $acc }) {
  workersInvocationsAdaptive(limit: 100, orderBy: [date_ASC], filter: { scriptName: $script, date_geq: $from, date_leq: $to }) {
    dimensions { date } sum { requests errors responseBodySize } quantiles { cpuTimeP50 wallTimeP50 } } } } }`;
export async function infraMonitor(env: Env, window: InfraWindow, now = Date.now()): Promise<InfraMonitor> {
  const key = new Request(`https://infra-monitor.internal/${window}`);
  const cache = (globalThis as { caches?: { default?: Cache } }).caches?.default;
  const hit = await cache?.match(key);
  if (hit) return (await hit.json()) as InfraMonitor;
  const today = Math.floor(now / DAY) * DAY;
  const from = today - (2 * window - 1) * DAY;
  const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const visits = await env.DB.prepare(
    `SELECT CAST(ts / ${DAY} AS INTEGER) AS d, count(DISTINCT visitor) AS v FROM events WHERE name = 'pageview' AND ts >= ? AND ${NOT_TEST} GROUP BY d`,
  )
    .bind(from)
    .all<{ d: number; v: number }>();
  const visitors = new Map(visits.results.map((r) => [dayOf(r.d * DAY), r.v]));
  let worker_error: string | null = null;
  const worker = new Map<string, { requests: number; errors: number; bytes: number; cpu: number | null; wall: number | null }>();
  if (!env.CF_ANALYTICS_TOKEN) worker_error = "CF_ANALYTICS_TOKEN is not set";
  else {
    try {
      const rows = (await cfQuery(env, DAILY_Q, { acc: env.CF_ACCOUNT_ID, script: WORKER, from: dayOf(from), to: dayOf(today) }, WorkerDailyAnalytics)).viewer.accounts[0]?.workersInvocationsAdaptive ?? [];
      // Quantiles come in microseconds.
      for (const r of rows)
        worker.set(r.dimensions.date, {
          requests: r.sum.requests ?? 0,
          errors: r.sum.errors ?? 0,
          bytes: r.sum.responseBodySize ?? 0,
          cpu: r.quantiles?.cpuTimeP50 == null ? null : r.quantiles.cpuTimeP50 / 1000,
          wall: r.quantiles?.wallTimeP50 == null ? null : r.quantiles.wallTimeP50 / 1000,
        });
    } catch (e) {
      worker_error = reportError(e).slice(0, 300);
    }
  }
  const days = Array.from({ length: 2 * window }, (_, i) => {
    const day = dayOf(from + i * DAY), w = worker.get(day);
    // A day Cloudflare returned no row for had no requests; when Cloudflare failed, the numbers are unknown (null).
    const n = (v: number | undefined) => (worker_error ? null : (v ?? 0));
    return { day, requests: n(w?.requests), errors: n(w?.errors), bytes: n(w?.bytes), cpu_p50_ms: w?.cpu ?? null, wall_p50_ms: w?.wall ?? null, visitors: visitors.get(day) ?? 0 };
  });
  let sends: Pick<InfraMonitor, "send_hours" | "send_last15" | "send_alert" | "send_error"> = { send_error: null };
  try {
    const rows = await sendRows(env, now - DAY, now);
    const last15 = sendHealth(newestSends(rows.filter((r) => r.ts >= now - SEND_ALERT.windowMs)).map((r) => r.rec), new Date(now - SEND_ALERT.windowMs).toISOString());
    sends = { send_hours: sendHours(rows, now), send_last15: last15, send_alert: sendAlert(last15), send_error: null };
  } catch (e) {
    sends = { send_error: reportError(e).slice(0, 300) };
  }
  const result: InfraMonitor = { window, days, worker_error, ...sends, generated_at: new Date(now).toISOString() };
  await cache?.put(key, new Response(JSON.stringify(result), { headers: { "cache-control": `max-age=${worker_error ? 60 : 600}` } }));
  return result;
}

// ponytail: raw rows parsed in JS (one row per copy of a send); move to SQL if a day ever passes this.
const SEND_ROWS_MAX = 100_000;
/** The send records stored in [from, to), oldest first (test people left out). A row that is not a record is skipped. */
export async function sendRows(env: Env, from: number, to: number) {
  const r = await env.DB.prepare(`SELECT ts, dims FROM events WHERE name = ? AND ts >= ? AND ts < ? AND ${NOT_TEST} ORDER BY ts LIMIT ${SEND_ROWS_MAX}`)
    .bind(SEND_EVENT, from, to)
    .all<{ ts: number; dims: string | null }>();
  return r.results.flatMap((x) => {
    try {
      const rec = SendRecord.safeParse(JSON.parse(x.dims ?? "null"));
      return rec.success ? [{ ts: x.ts, rec: rec.data }] : [];
    } catch {
      return [];
    }
  });
}

/** POST /api/metrics/sends: one D1 `send` event per record copy (one batch). Never throws: the numbers are best effort. */
export async function recordSends(env: Pick<Env, "DB">, email: string, sends: readonly SendRecord[]) {
  const now = Date.now();
  try {
    await env.DB.batch(sends.map((r) => env.DB.prepare(`INSERT INTO events (name, user, dims, ts) VALUES (?, ?, ?, ?)`).bind(SEND_EVENT, email, fitDims(r), now)));
  } catch (error) {
    console.error("send records failed", { error: String(error) });
  }
}
