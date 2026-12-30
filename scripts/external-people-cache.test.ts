// GET /api/metrics/external-people reads one stored list (src/externalPeople.ts sharedExternalPeople): the room check runs
// first, a second call reads no table of people or events, concurrent calls compute once, and a failure is not stored.
//   bun test scripts/external-people-cache.test.ts
import { Database } from "bun:sqlite";
import { afterAll, expect, mock, test } from "bun:test";
import { Hono } from "hono";
import { AI_SPEND_SCHEMA } from "../src/aiSpendStore";
import type { ApiCtx, ApiServices } from "../src/api";
import { EVENT_TOTALS_SCHEMA } from "../src/eventTotals";
import type { Env } from "../src/index";
import { ORG_DOMAINS_SCHEMA } from "../src/orgDomains";
import { ExternalPeople } from "../shared/schemas";

// The same stub as the other room tests: one module for every file of a `bun test` run.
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
const { expireExternalPeople, externalPeople, sharedExternalPeople } =
  await import("../src/externalPeople");
const { D1_WAITS } = await import("../src/d1Read");
const WAITS = [...D1_WAITS];
D1_WAITS.fill(0);
afterAll(() => void D1_WAITS.splice(0, WAITS.length, ...WAITS));

const DAY = 86_400_000;
const NOW = Date.now();
const SCHEMA = [
  `CREATE TABLE events (id INTEGER PRIMARY KEY, name TEXT NOT NULL, path TEXT, visitor TEXT, country TEXT, user TEXT, dims TEXT, ts INTEGER NOT NULL)`,
  `CREATE INDEX events_ts ON events (ts)`,
  `CREATE INDEX events_name_ts ON events (name, ts)`,
  `CREATE INDEX events_user_ts ON events (user, ts)`,
  `CREATE TABLE users (email TEXT PRIMARY KEY, created_at INTEGER, name TEXT)`,
  `CREATE TABLE books (id TEXT PRIMARY KEY, dm TEXT)`,
  `CREATE TABLE members (book_id TEXT, email TEXT, PRIMARY KEY (book_id, email))`,
  `CREATE INDEX members_email ON members (email)`,
  `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, created_at INTEGER, seen_at INTEGER)`,
  `CREATE INDEX agents_email ON agents (email)`,
  `CREATE TABLE router_log (ts INTEGER)`,
  EVENT_TOTALS_SCHEMA,
  ORG_DOMAINS_SCHEMA,
  ...AI_SPEND_SCHEMA,
];

/** D1 over bun:sqlite. `failures`: how many of the next reads fail. `most`: the most reads at the same time. */
function setup() {
  const raw = new Database(":memory:");
  for (const q of SCHEMA) raw.run(q);
  const state = { reads: [] as string[], failures: 0, now: 0, most: 0 };
  const run = async <T>(sql: string, go: () => T): Promise<T> => {
    if (/report_state/.test(sql)) return go();
    state.reads.push(sql);
    state.most = Math.max(state.most, ++state.now);
    await Bun.sleep(1);
    state.now--;
    if (state.failures > 0) {
      state.failures--;
      throw new Error("D1_ERROR: D1 DB is overloaded.");
    }
    return go();
  };
  const DB = {
    prepare: (sql: string) => ({
      bind: (...args: never[]) => ({
        all: () => run(sql, () => ({ results: raw.query(sql).all(...args) })),
        first: () => run(sql, () => raw.query(sql).get(...args) ?? null),
        run: () =>
          run(sql, () => ({
            meta: { changes: raw.query(sql).run(...args).changes },
          })),
      }),
    }),
  };
  const person = (email: string, days: number) =>
    raw.run(`INSERT INTO users VALUES (?, ?, ?)`, [
      email,
      NOW - days * DAY,
      email.split("@")[0]!,
    ]);
  person("ana@example.com", 1);
  person("bia@example.com", 20);
  person("caio@example.com", 60);
  person("dani@deco.cx", 2);
  const event = (name: string, user: string, days: number, dims = "{}") =>
    raw.run(`INSERT INTO events (name, user, dims, ts) VALUES (?, ?, ?, ?)`, [
      name,
      user,
      dims,
      NOW - days * DAY,
    ]);
  event("message", "ana@example.com", 0.5);
  event("message", "bia@example.com", 10, '{"agent":1}');
  event("message", "bia@example.com", 10, '{"agent":tr');
  event("message", "caio@example.com", 95);
  event("message", "dani@deco.cx", 1);
  raw.run(`INSERT INTO books VALUES ('room', NULL), ('si1', NULL)`);
  raw.run(
    `INSERT INTO members VALUES ('room', 'bia@example.com'), ('si1', 'ana@example.com')`,
  );
  raw.run(
    `INSERT INTO agents VALUES ('1', 'bia@example.com', 'claude-code', 1, 2)`,
  );
  return { raw, state, env: { DB } as unknown as Env };
}

/** The real route over the real store, for a member of `rooms`; only "report00" is a report room. */
function client(env: Env, rooms: string[]) {
  const svc = {
    reportRoom: (room) => room === "report00",
    isMember: async (room) => rooms.includes(room),
    externalPeople: (since) => sharedExternalPeople(env, since),
  } satisfies Partial<ApiServices>;
  const app = new Hono<ApiCtx>()
    .use(async (c, next) => {
      c.set("svc", svc as unknown as ApiServices);
      await next();
    })
    .route("/", uploadsApi);
  return (query: string) =>
    app.request(`/api/metrics/external-people?${query}`);
}
const names = (r: ExternalPeople) => r.people.map((p) => p.name);

test("the numbers of each external person, one read after the other", async () => {
  const { state, env } = setup();
  const got = await externalPeople(env, NOW);
  expect(names(got)).toEqual(["ana", "bia", "caio"]);
  expect(
    got.people.map((p) => [
      p.step,
      p.human_messages,
      p.agent_messages,
      p.active_days_7d,
      p.active_days_14d,
      p.rooms,
      p.agent_client,
    ]),
  ).toEqual([
    ["message", 1, 0, 1, 1, 0, null],
    ["agent_acted", 1, 1, 0, 1, 1, "claude-code"],
    ["joined", 0, 0, 0, 0, 0, null],
  ]);
  expect(state.reads.length).toBe(5);
  expect(state.most).toBe(1);
});

test("a second call reads nothing, for any since; generated_at is the time of the computation", async () => {
  const { raw, state, env } = setup();
  const get = client(env, ["report00"]);
  const ask = async (q = "") =>
    ExternalPeople.parse(await (await get(`room=report00${q}`)).json());
  const first = await ask();
  state.reads.length = 0;
  await Bun.sleep(5);
  expect(await ask()).toEqual(first);
  const day = new Date(NOW - 30 * DAY).toISOString().slice(0, 10);
  const cohort = await ask(`&since=${day}`);
  expect(names(cohort)).toEqual(["ana", "bia"]);
  expect([cohort.since, cohort.generated_at]).toEqual([
    day,
    first.generated_at,
  ]);
  expect(state.reads).toEqual([]);
  // One row for every since: no other copy of the names and e-mails.
  expect(raw.query(`SELECT k FROM report_state`).all()).toEqual([
    { k: "external_people" },
  ]);
});

test("the room check runs before the stored list is served", async () => {
  const { env } = setup();
  expect((await client(env, ["report00"])("room=report00")).status).toBe(200);
  expect((await client(env, [])("room=report00")).status).toBe(403);
  expect((await client(env, ["other000"])("room=other000")).status).toBe(403);
  expect((await client(env, ["report00"])("")).status).toBe(403);
});

test("concurrent calls compute once, and waitUntil keeps the read alive", async () => {
  const { state, env } = setup();
  const later: Promise<unknown>[] = [];
  const got = await Promise.all(
    [null, null, NOW - 30 * DAY, null].map((since) =>
      sharedExternalPeople(env, since, (p) => later.push(p)),
    ),
  );
  expect(new Set(got.map((g) => g.generated_at)).size).toBe(1);
  expect(state.reads.length).toBe(5);
  expect(later.length).toBe(1);
});

test("a stale list is served at once while it is computed again", async () => {
  const { raw, env } = setup();
  const old = await sharedExternalPeople(env);
  raw.run(`UPDATE report_state SET until = ?`, [Date.now() - 1]);
  raw.run(`DELETE FROM users WHERE email = 'ana@example.com'`);
  const later: Promise<unknown>[] = [];
  expect(await sharedExternalPeople(env, null, (p) => later.push(p))).toEqual(
    old,
  );
  await Promise.all(later);
  expect(names(await sharedExternalPeople(env))).toEqual(["bia", "caio"]);
});

test("a failed read does not stay: nothing is stored and the next call computes", async () => {
  const { raw, state, env } = setup();
  const get = client(env, ["report00"]);
  state.failures = 100;
  expect((await get("room=report00")).status).toBe(500);
  expect(raw.query(`SELECT v, lease FROM report_state`).all()).toEqual([
    { v: null, lease: null },
  ]);
  state.failures = 2;
  expect((await get("room=report00")).status).toBe(200);
});

test("the cron removes a list that is out of date, not a fresh one", async () => {
  const { raw, env } = setup();
  await sharedExternalPeople(env);
  const stored = () =>
    (raw.query(`SELECT v FROM report_state`).get() as { v: string | null }).v;
  await expireExternalPeople(env);
  expect(stored()).not.toBeNull();
  await expireExternalPeople(env, Date.now() + 700_000);
  expect(stored()).toBeNull();
  expect((await sharedExternalPeople(env)).people.length).toBe(3);
});

test("the reads by person use the index on the person", async () => {
  const { raw, state, env } = setup();
  await externalPeople(env, NOW);
  const plan = (table: string) => {
    const sql = state.reads.find((q) =>
      new RegExp(`FROM ${table}\\b`).test(q),
    )!;
    const args = Array.from(
      {
        length: Math.max(
          ...[...sql.matchAll(/\?(\d)/g)].map((m) => Number(m[1])),
        ),
      },
      () => "[]",
    );
    return raw
      .query<{ detail: string }, string[]>(`EXPLAIN QUERY PLAN ${sql}`)
      .all(...args)
      .map((p) => p.detail)
      .join("\n");
  };
  expect(plan("events")).toContain(
    "USING INDEX events_user_ts (user=? AND ts>?)",
  );
  expect(plan("members m")).toContain("USING INDEX members_email (email=?)");
  expect(plan("agents")).toContain("USING INDEX agents_email (email=?)");
});
