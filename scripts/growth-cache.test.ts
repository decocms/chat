// GET /api/metrics/growth reads a stored report (src/reports.ts sharedGrowth): each window, segment and since has its
// own, the room check runs before any stored one is served, and a failed D1 scan does not hide the stored one. With
// nothing stored, the report reads the events one day at a time, and a D1 burst does not fail it. A finished day is read
// one time (src/growthDays.ts).
//   bun test scripts/growth-cache.test.ts
import { Database } from "bun:sqlite";
import { afterAll, expect, mock, test } from "bun:test";
import { Hono } from "hono";
import { AI_SPEND_SCHEMA, D1_VALUE } from "../src/aiSpendStore";
import type { ApiCtx, ApiServices } from "../src/api";
import { ORG_DOMAINS_SCHEMA } from "../src/orgDomains";
import type { Env } from "../src/index";
import { GrowthMetrics } from "../shared/schemas";

// The same stub as the other room tests (scripts/inbox-brief-open.test.ts): one module for every file of a `bun test` run.
mock.module("cloudflare:workers", () => ({
  DurableObject: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
  WorkerEntrypoint: class {},
  WorkflowEntrypoint: class {},
  env: {},
}));
const { uploadsApi } = await import("../src/api");
const { growthMetrics, sharedGrowth } = await import("../src/reports");
const { FILL_WAIT, expireGrowthDays } = await import("../src/growthDays");
FILL_WAIT.ms = 0;
const { D1_WAITS } = await import("../src/d1Read");
const WAITS = [...D1_WAITS];
D1_WAITS.fill(0);
afterAll(() => void D1_WAITS.splice(0, WAITS.length, ...WAITS));

const SCHEMA = [
  `CREATE TABLE events (id INTEGER PRIMARY KEY, name TEXT NOT NULL, path TEXT, visitor TEXT, country TEXT, user TEXT, dims TEXT, ts INTEGER NOT NULL)`,
  `CREATE TABLE users (email TEXT PRIMARY KEY, created_at INTEGER)`,
  `CREATE TABLE books (id TEXT PRIMARY KEY, owner TEXT, dm TEXT)`,
  `CREATE TABLE agents (email TEXT, seen_at INTEGER)`,
  `CREATE TABLE machines (email TEXT, kind TEXT, seen_at INTEGER)`,
  `CREATE TABLE router_log (ts INTEGER)`,
  ORG_DOMAINS_SCHEMA,
  ...AI_SPEND_SCHEMA,
];
const SCAN = /FROM (events|users)/;

/** D1 over bun:sqlite; with `overloaded` every scan fails, as on 2026-12-22, and report_state still answers. */
function setup() {
  const raw = new Database(":memory:");
  for (const q of SCHEMA) raw.run(q);
  // failures: how many of the next scans fail (a short burst).
  // stateFailures: the same for the statements on report_state.
  const state = { queries: [] as string[], overloaded: false, failures: 0, stateFailures: 0 };
  const read = (sql: string) => {
    state.queries.push(sql);
    if (state.overloaded && SCAN.test(sql)) throw new Error("D1 DB is overloaded");
    if (state.failures > 0 && SCAN.test(sql)) {
      state.failures--;
      throw new Error("D1_ERROR: D1 DB is overloaded. Requests queued for too long.");
    }
    if (state.stateFailures > 0 && /report_state/.test(sql)) {
      state.stateFailures--;
      throw new Error("D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10 second window.");
    }
    return raw.query(sql);
  };
  const DB = {
    prepare: (sql: string) => ({
      bind: (...args: never[]) => ({
        all: async () => ({ results: read(sql).all(...args) }),
        first: async () => read(sql).get(...args) ?? null,
        run: async () => ({ meta: { changes: read(sql).run(...args).changes } }),
      }),
    }),
  };
  return { raw, state, env: { DB } as unknown as Env };
}

/** The real route over the real report, for a person who is a member of `rooms`; only "report00" is a report room. */
function client(env: Env, rooms: string[]) {
  const svc = {
    reportRoom: (room) => room === "report00",
    isMember: async (room) => rooms.includes(room),
    growthMetrics: (window, segment, since) => sharedGrowth(env, window, { segment, since }),
  } satisfies Partial<ApiServices>;
  const app = new Hono<ApiCtx>()
    .use(async (c, next) => {
      c.set("svc", svc as unknown as ApiServices);
      await next();
    })
    .route("/", uploadsApi);
  return (query: string) => app.request(`/api/metrics/growth?${query}`);
}

test("each window, segment and since has its own stored report", async () => {
  const { raw, state, env } = setup();
  const get = client(env, ["report00"]);
  const variants = ["days=7", "days=14", "days=30", "days=30&segment=external", "days=30&since=2026-12-01", "days=30&since=2026-12-02", "days=30&segment=external&since=2026-12-01"];
  const ask = async (q: string) => GrowthMetrics.parse(await (await get(`room=report00&${q}`)).json());
  const first = [];
  for (const q of variants) first.push(await ask(q));
  expect(first.map((r) => [r.window, r.segment, r.since])).toEqual([
    [7, "all", null],
    [14, "all", null],
    [30, "all", null],
    [30, "external", null],
    [30, "all", "2026-12-01"],
    [30, "all", "2026-12-02"],
    [30, "external", "2026-12-01"],
  ]);
  expect(raw.query(`SELECT count(*) AS n FROM report_state WHERE k NOT GLOB 'growth_day_*' AND k NOT GLOB 'growth_open_*'`).get()).toEqual({ n: variants.length });
  state.queries.length = 0;
  for (const [i, q] of variants.entries()) expect(await ask(q)).toEqual(first[i]!);
  expect(state.queries.some((q) => SCAN.test(q))).toBe(false);
});

test("the room check runs before a stored report is served", async () => {
  const { state, env } = setup();
  expect((await client(env, ["report00"])("room=report00&days=30")).status).toBe(200);
  state.queries.length = 0;
  // Not a member of the report room; a member of a room that is not a report room; no room.
  expect((await client(env, [])("room=report00&days=30")).status).toBe(403);
  expect((await client(env, ["other000"])("room=other000&days=30")).status).toBe(403);
  expect((await client(env, ["report00"])("days=30")).status).toBe(403);
  expect(state.queries).toEqual([]);
});

test("D1 overloaded: the stale report is served, and the failed recompute does not lose it", async () => {
  const { raw, state, env } = setup();
  const stored = await sharedGrowth(env, 30);
  raw.run(`UPDATE report_state SET until = ?`, [Date.now() - 1]);
  state.overloaded = true;
  for (let i = 0; i < 2; i++) {
    const later: Promise<unknown>[] = [];
    expect(await sharedGrowth(env, 30, {}, (p) => later.push(p))).toEqual(stored);
    await Promise.all(later);
  }
  // Each recompute tried its first scan more than once.
  expect(state.queries.filter((q) => SCAN.test(q)).length).toBeGreaterThanOrEqual(6);
});

test("concurrent calls share one read, which waitUntil keeps alive when the first request ends", async () => {
  const { state, env } = setup();
  const later: Promise<unknown>[] = [];
  const got = await Promise.all(Array.from({ length: 5 }, () => sharedGrowth(env, 7, {}, (p) => later.push(p))));
  expect(new Set(got.map((g) => g.generated_at)).size).toBe(1);
  // The lease of the report and the one of the open day.
  expect(state.queries.filter((q) => /INSERT INTO report_state/.test(q)).length).toBe(2);
  expect(later.length).toBe(1);
});

const DAY = 86_400_000;
const BRT = 3 * 3600_000;
const NOW = Date.UTC(2026, 11, 28, 13, 25);

/** 80 days of events of 41 people (one of them a test person), at every hour, with an invalid dims now and then. */
function seed(raw: Database) {
  const names = ["agent_call", "message", "pageview", "login", "login_code_sent", "signup"];
  const insert = raw.query(`INSERT INTO events (name, visitor, user, dims, ts) VALUES (?, ?, ?, ?, ?)`);
  let r = 7;
  const next = (n: number) => (r = (r * 48271) % 2147483647) % n;
  for (let i = 0; i < 6000; i++) {
    const who = next(43);
    const user = who === 42 ? null : who === 41 ? "" : who === 40 ? "bot@test.chat.decocms.com" : `p${who}@${who % 2 ? "deco.cx" : "example.com"}`;
    const dims = next(50) === 0 ? '{"agent":tr' : JSON.stringify({ agent: next(2) === 1, ref: "https://news.example.com/x", utm: next(3) ? undefined : "mail" });
    insert.run(names[next(names.length)]!, `v${next(30)}`, user, dims, NOW - next(80 * 24 * 60) * 60_000);
  }
  for (let i = 0; i < 41; i++) raw.run(`INSERT INTO users VALUES (?, ?)`, [`p${i}@${i % 2 ? "deco.cx" : "example.com"}`, NOW - i * 1.1 * DAY]);
}

test("the active people and the retention are the same as with one read of the whole window", async () => {
  const { raw, env } = setup();
  seed(raw);
  for (const window of [7, 30] as const) {
    for (const segment of ["all", "external"] as const) {
      const got = await growthMetrics(env, window, NOW, { segment });
      const only = segment === "external" ? `AND user LIKE '%@example.com'` : "";
      const active = raw
        .query<{ d: number; n: number }, []>(
          `SELECT CAST((ts - ${BRT}) / ${DAY} AS INTEGER) AS d, count(DISTINCT user) AS n FROM events
           WHERE user != '' AND name != 'login_code_sent' AND user NOT LIKE '%@test.chat.decocms.com' ${only} GROUP BY d`,
        )
        .all();
      const byDay = new Map(active.map((a) => [new Date(a.d * DAY).toISOString().slice(0, 10), a.n]));
      expect(got.days.map((x) => x.active)).toEqual(got.days.map((x) => byDay.get(x.day) ?? 0));
      expect(got.days.some((x) => x.active > 0)).toBe(true);
      const firsts = raw
        .query<{ user: string; ts: number }, [number]>(
          `SELECT user, min(ts) AS ts FROM events WHERE ts >= ? AND user != '' AND name != 'login_code_sent' ${only}
           GROUP BY user, date(ts / 1000, 'unixepoch')`,
        )
        .all(NOW - 70 * DAY);
      const week = (n: number) => new Set(firsts.filter((f) => f.ts >= NOW - (n + 1) * 7 * DAY && f.ts < NOW - n * 7 * DAY).map((f) => f.user));
      expect([got.retention.last_week, got.retention.this_week]).toEqual([week(1).size, week(0).size]);
      expect(got.retention.back).toBe([...week(1)].filter((u) => week(0).has(u)).length);
    }
  }
});

const SCANS = /FROM events/;
const indexes = (raw: Database) => {
  raw.run(`CREATE INDEX events_ts ON events (ts)`);
  raw.run(`CREATE INDEX events_name_ts ON events (name, ts)`);
  raw.run(`CREATE INDEX events_user_ts ON events (user, ts)`);
};

test("a finished day is read one time, for every window, segment and since; the open day again after 10 minutes", async () => {
  const { raw, state, env } = setup();
  indexes(raw);
  seed(raw);
  await growthMetrics(env, 30, NOW, { segment: "external" });
  const scans = state.queries.filter((q) => SCANS.test(q));
  expect(scans.length).toBe(61);
  const plan = raw.query<{ detail: string }, [number, number]>(`EXPLAIN QUERY PLAN ${scans[0]!}`).all(0, 1);
  expect(plan.map((p) => p.detail).join("\n")).toContain("USING INDEX events_ts (ts>? AND ts<?)");
  state.queries.length = 0;
  for (const window of [7, 14, 30] as const) for (const since of [null, NOW - 20 * DAY]) await growthMetrics(env, window, NOW, { since });
  expect(state.queries.filter((q) => SCANS.test(q))).toEqual([]);
  raw.run(`UPDATE report_state SET until = 0 WHERE k GLOB 'growth_open_*'`);
  await growthMetrics(env, 30, NOW);
  expect(state.queries.filter((q) => SCANS.test(q)).length).toBe(1);
  // The next day: yesterday is finished now, and today is open.
  state.queries.length = 0;
  await growthMetrics(env, 30, NOW + DAY);
  expect(state.queries.filter((q) => SCANS.test(q)).length).toBe(2);
});

test("a fill that stops goes on from the days that it stored", async () => {
  const { state, env } = setup();
  let left = 20;
  const { prepare } = env.DB;
  env.DB.prepare = (sql: string) => {
    if (SCANS.test(sql) && left-- <= 0) throw new Error("D1_ERROR: D1 DB is overloaded.");
    return prepare(sql);
  };
  await expect(growthMetrics(env, 30, NOW)).rejects.toThrow("overloaded");
  left = 1000;
  state.queries.length = 0;
  await growthMetrics(env, 30, NOW);
  expect(state.queries.filter((q) => SCANS.test(q)).length).toBe(41);
});

test("the stored days have no e-mail, and the cron removes the ones that no report needs", async () => {
  const { raw, env } = setup();
  seed(raw);
  await growthMetrics(env, 30, NOW);
  const stored = () => raw.query<{ k: string; v: string }, []>(`SELECT k, v FROM report_state WHERE k GLOB 'growth_*'`).all();
  expect(stored().length).toBe(61);
  expect(stored().some((r) => /"p\d+@/.test(r.v))).toBe(false);
  // Rows of another version of the facts, as after a change of the version number: no code reads them again.
  const today = Math.floor((NOW - BRT) / DAY);
  for (const k of [`growth_day_0_${today - 1}`, `growth_open_0_${today}_${today}`, `growth_day_9_${today - 1}`]) raw.run(`INSERT INTO report_state (k, v) VALUES (?, '{}')`, [k]);
  raw.run(`INSERT INTO report_state (k, v) VALUES ('growth_30_all_', '{}')`);
  await expireGrowthDays(env, NOW);
  expect(stored().filter((r) => /^growth_(day|open)_[^1]/.test(r.k))).toEqual([]);
  // The days of this version, and the stored report.
  expect(stored().length).toBe(62);
  raw.run(`DELETE FROM report_state WHERE k = 'growth_30_all_'`);
  await expireGrowthDays(env, NOW + 10 * DAY);
  expect(stored().length).toBe(50);
});

test("a day too large for one D1 value is not stored, and the report still answers", async () => {
  const { raw, state, env } = setup();
  seed(raw);
  const want = await growthMetrics(env, 30, NOW);
  const max = D1_VALUE.max;
  try {
    // One large finished day, then every day and the open one.
    const sizes = raw.query<{ n: number }, []>(`SELECT length(CAST(v AS BLOB)) AS n FROM report_state WHERE k GLOB 'growth_day_*' ORDER BY n DESC`).all();
    for (const limit of [sizes[0]!.n - 1, 10]) {
      raw.run(`DELETE FROM report_state`);
      D1_VALUE.max = limit;
      for (let i = 0; i < 2; i++) expect(await growthMetrics(env, 30, NOW)).toEqual(want);
    }
    expect(raw.query(`SELECT v FROM report_state WHERE v IS NOT NULL`).all()).toEqual([]);
    expect(raw.query(`SELECT k FROM report_state WHERE lease IS NOT NULL`).all()).toEqual([]);
    expect(state.queries.length).toBeGreaterThan(0);
  } finally {
    D1_VALUE.max = max;
  }
});

/** The numbers of the report with one SQL read of events for each, as before the stored days. */
function plain(raw: Database, window: number, now: number, person: string) {
  const end = (Math.floor((now - BRT) / DAY) + 1) * DAY + BRT, from = end - 2 * window * DAY, start = end - window * DAY;
  const bucket = `CAST((ts - ${BRT}) / ${DAY} AS INTEGER)`;
  const dim = (key: string) => `CASE WHEN json_valid(dims) THEN json_extract(dims, '$.${key}') END`;
  const real = `coalesce(user, '') NOT LIKE '%@test.chat.decocms.com'`;
  const all = <T>(sql: string, ...args: number[]) => raw.query<T, number[]>(sql).all(...args);
  const events = all<{ d: number; name: string; n: number; v: number }>(
    `SELECT ${bucket} AS d, name, count(*) AS n, count(DISTINCT coalesce(nullif(visitor, ''), user)) AS v FROM events WHERE ts >= ? AND ts < ? AND ${real} AND ${person} GROUP BY d, name`, from, end);
  const agent = all<{ d: number; n: number }>(`SELECT ${bucket} AS d, count(*) AS n FROM events WHERE name = 'message' AND ${dim("agent")} = 1 AND ts >= ? AND ts < ? AND ${real} AND ${person} GROUP BY d`, from, end);
  const people = all<{ name: string; n: number }>(`SELECT name, count(DISTINCT user) AS n FROM events WHERE user != '' AND ts >= ? AND ts < ? AND ${real} AND ${person} GROUP BY name`, start, end);
  const top = (key: string, limit: number) => all<{ k: string | null; v: number }>(`SELECT ${dim(key)} AS k, count(DISTINCT visitor) AS v FROM events WHERE name = 'pageview' AND ts >= ? AND ts < ? AND ${person} GROUP BY k HAVING k != '' ORDER BY v DESC LIMIT ${limit}`, start, end);
  const first = Math.floor((from - BRT) / DAY);
  return {
    days: Array.from({ length: 2 * window }, (_, i) => {
      const ev = (name: string) => events.find((e) => e.d === first + i && e.name === name);
      return [ev("pageview")?.v ?? 0, ev("pageview")?.n ?? 0, ev("login")?.v ?? 0, ev("signup")?.n ?? 0, ev("message")?.n ?? 0, agent.find((a) => a.d === first + i)?.n ?? 0];
    }),
    funnel: ["login", "signup", "book_created", "agent_connected"].map((name) => people.find((p) => p.name === name)?.n ?? 0),
    sources: top("ref", 5).map((r) => [new URL(r.k!).hostname, r.v]),
    utm: top("utm", 10).map((r) => [r.k!, r.v]),
  };
}

test("the same numbers as one SQL read for each, at any hour of the São Paulo day", async () => {
  const { raw, env } = setup();
  seed(raw);
  const midnight = Date.UTC(2026, 11, 28, 3);
  for (const now of [NOW, midnight - 1000, midnight + 1000, midnight + 2 * 3600_000]) {
    raw.run(`DELETE FROM report_state`);
    for (const window of [7, 30] as const)
      for (const segment of ["all", "external"] as const)
        for (const since of [null, now - 20 * DAY]) {
          const person = [segment === "external" ? `user LIKE '%@example.com'` : "1", since ? `user IN (SELECT email FROM users WHERE created_at >= ${since})` : "1"].join(" AND ");
          const got = await growthMetrics(env, window, now, { segment, since });
          expect({
            days: got.days.map((x) => [x.visitors, x.pageviews, x.logins, x.signups, x.messages, x.agent_messages]),
            funnel: got.funnel.slice(1).map((f) => f.n),
            sources: got.sources.map((x) => [x.host, x.visitors]),
            utm: got.utm.map((x) => [x.source, x.visitors]),
          }).toEqual(plain(raw, window, now, person));
        }
  }
});

test("nothing stored yet: a short D1 burst does not fail the report, a long one does and stores nothing", async () => {
  const { raw, state, env } = setup();
  const get = client(env, ["report00"]);
  state.overloaded = true;
  expect((await get("room=report00&days=30")).status).toBe(500);
  expect(raw.query(`SELECT DISTINCT v, lease FROM report_state`).all()).toEqual([{ v: null, lease: null }]);
  state.overloaded = false;
  state.failures = 2;
  expect((await get("room=report00&days=30")).status).toBe(200);
  expect(state.failures).toBe(0);
});

test("the waits of a read are longer than D1's window of 10 seconds", () => {
  expect(WAITS.reduce((a, b) => a + b, 0)).toBeGreaterThan(10_000);
});

test("a D1 burst on the room check or on the stored report does not fail the route", async () => {
  const { state, env } = setup();
  let checks = 0;
  const svc = {
    reportRoom: () => true,
    isMember: async () => {
      if (checks++ < 2) throw new Error("D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10 second window.");
      return true;
    },
    growthMetrics: (window, segment, since) => sharedGrowth(env, window, { segment, since }),
  } satisfies Partial<ApiServices>;
  const app = new Hono<ApiCtx>()
    .use(async (c, next) => {
      c.set("svc", svc as unknown as ApiServices);
      await next();
    })
    .route("/", uploadsApi);
  // Computed and stored, then served from the store.
  for (let i = 0; i < 2; i++) {
    state.stateFailures = 3;
    expect((await app.request("/api/metrics/growth?room=report00&days=14")).status).toBe(200);
    expect(state.stateFailures).toBe(0);
  }
  expect(checks).toBe(4);
});
