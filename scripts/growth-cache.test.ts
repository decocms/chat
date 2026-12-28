// GET /api/metrics/growth reads a stored report (src/reports.ts sharedGrowth): each window, segment and since has its
// own, the room check runs before any stored one is served, and a failed D1 scan does not hide the stored one. With
// nothing stored, the report reads every event one week at a time, and a D1 burst does not fail it.
//   bun test scripts/growth-cache.test.ts
import { Database } from "bun:sqlite";
import { afterAll, expect, mock, test } from "bun:test";
import { Hono } from "hono";
import { AI_SPEND_SCHEMA } from "../src/aiSpendStore";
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
  expect(raw.query(`SELECT count(*) AS n FROM report_state`).get()).toEqual({ n: variants.length });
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
  expect(state.queries.filter((q) => /INSERT INTO report_state/.test(q)).length).toBe(1);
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
    const dims = next(50) === 0 ? '{"agent":tr' : JSON.stringify({ agent: next(2) === 1, ref: "https://news.example.com/x" });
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

test("a read of every event covers one week at most and uses events_ts", async () => {
  const { raw, state, env } = setup();
  raw.run(`CREATE INDEX events_ts ON events (ts)`);
  raw.run(`CREATE INDEX events_name_ts ON events (name, ts)`);
  raw.run(`CREATE INDEX events_user_ts ON events (user, ts)`);
  await growthMetrics(env, 30, NOW, { segment: "external" });
  const all = state.queries.filter((q) => /FROM events/.test(q) && !/name (=|IN)/.test(q));
  expect(all.length).toBe(11);
  for (const q of new Set(all)) {
    const plan = raw.query<{ detail: string }, [number, number]>(`EXPLAIN QUERY PLAN ${q}`).all(0, 1);
    expect(plan.map((p) => p.detail).join("\n")).toContain("USING INDEX events_ts (ts>? AND ts<?)");
  }
});

test("nothing stored yet: a short D1 burst does not fail the report, a long one does and stores nothing", async () => {
  const { raw, state, env } = setup();
  const get = client(env, ["report00"]);
  state.overloaded = true;
  expect((await get("room=report00&days=30")).status).toBe(500);
  expect(raw.query(`SELECT v, lease FROM report_state`).all()).toEqual([{ v: null, lease: null }]);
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
