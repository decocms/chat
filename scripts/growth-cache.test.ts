// GET /api/metrics/growth reads a stored report (src/reports.ts sharedGrowth): each window, segment and since has its
// own, the room check runs before any stored one is served, and a failed D1 scan does not hide the stored one.
//   bun test scripts/growth-cache.test.ts
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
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
const { sharedGrowth } = await import("../src/reports");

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
  const state = { queries: [] as string[], overloaded: false };
  const read = (sql: string) => {
    state.queries.push(sql);
    if (state.overloaded && SCAN.test(sql)) throw new Error("D1 DB is overloaded");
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
  expect(state.queries.filter((q) => SCAN.test(q)).length).toBeGreaterThan(8);
});

test("concurrent calls share one read, which waitUntil keeps alive when the first request ends", async () => {
  const { state, env } = setup();
  const later: Promise<unknown>[] = [];
  const got = await Promise.all(Array.from({ length: 5 }, () => sharedGrowth(env, 7, {}, (p) => later.push(p))));
  expect(new Set(got.map((g) => g.generated_at)).size).toBe(1);
  expect(state.queries.filter((q) => /INSERT INTO report_state/.test(q)).length).toBe(1);
  expect(later.length).toBe(1);
});
