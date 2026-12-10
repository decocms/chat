// The `events` retention (src/eventRetention.ts) over an in-memory SQLite: old rows go in batches, and what the
// all-time readers need (logins, cost totals, the last catch-up e-mail, last seen) is folded into event_totals first.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
mock.module("cloudflare:workers", () => ({
  DurableObject: class {},
  WorkerEntrypoint: class {},
  env: {},
}));
const { EVENT_TOTALS_SCHEMA, EVENTS_KEEP_DAYS, pruneEvents } =
  await import("../src/eventRetention");
const { DIGEST_LAST_SQL, LOGINS_SQL } = await import("../src/eventTotals");

const DAY = 86_400_000;
function d1() {
  const db = new Database(":memory:");
  db.exec(
    `CREATE TABLE events (id INTEGER PRIMARY KEY, name TEXT NOT NULL, path TEXT, visitor TEXT, country TEXT, user TEXT, dims TEXT, ts INTEGER NOT NULL)`,
  );
  db.exec(`CREATE INDEX events_ts ON events (ts)`);
  db.exec(`CREATE INDEX events_name_ts ON events (name, ts)`);
  db.exec(`CREATE INDEX events_user_ts ON events (user, ts)`);
  db.exec(EVENT_TOTALS_SCHEMA);
  const queries = new Set<string>();
  const stmt = (query: string, args: unknown[]) => ({
    bind: (...values: unknown[]) => stmt(query, values),
    first: async () => db.query(query).get(...(args as never[])) ?? null,
    all: async () => ({ results: db.query(query).all(...(args as never[])) }),
    run: async () => ({
      meta: { changes: db.query(query).run(...(args as never[])).changes },
    }),
  });
  const DB = {
    prepare: (query: string) => (queries.add(query), stmt(query, [])),
    // A D1 batch is one transaction.
    batch: async (stmts: { run(): Promise<unknown> }[]) => {
      db.exec("BEGIN");
      const out = [];
      for (const s of stmts) out.push(await s.run());
      db.exec("COMMIT");
      return out;
    },
  } as unknown as D1Database;
  const add = (name: string, user: string | null, dims: unknown, ts: number) =>
    db
      .query(`INSERT INTO events (name, user, dims, ts) VALUES (?, ?, ?, ?)`)
      .run(
        name,
        user,
        dims === undefined
          ? null
          : typeof dims === "string"
            ? dims
            : JSON.stringify(dims),
        ts,
      );
  return { db, env: { DB }, add, queries };
}

test("old rows go; logins, costs, the last digest and last seen stay for all time", async () => {
  const { db, env, add } = d1();
  const now = Date.UTC(2026, 11, 10);
  const old = now - (EVENTS_KEEP_DAYS + 10) * DAY;
  add("login", "ana@x.test", { method: "google" }, old);
  add("login", "ana@x.test", { method: "google" }, old + 1);
  add("login", "ana@x.test", undefined, old + 2);
  add("login", "ana@x.test", { method: "google" }, now - DAY);
  add("classify", "ana@x.test", { model: "m1", cost: 0.5 }, old);
  add("classify", null, { model: "m1", cost: 0.25 }, old + 5);
  add("digest_mail", "ana@x.test", {}, old + 3);
  add("agent_connected", "bob@x.test", {}, old + 4);
  add("pageview", null, { ref: "x" }, old);
  // A row SQLite's JSON cannot read (a cut emoji): it goes, it does not stop the batch.
  add("login", "bob@x.test", '{"method": "goo', old + 6);
  add("pageview", null, {}, now - DAY);

  expect(await pruneEvents(env, now)).toBe(9);
  expect(db.query(`SELECT count(*) AS n FROM events`).get()).toEqual({ n: 2 });
  expect(
    db
      .query(
        `SELECT name, user, k, n, cost, first, last FROM event_totals ORDER BY name, user, k`,
      )
      .all(),
  ).toEqual([
    {
      name: "*",
      user: "ana@x.test",
      k: "",
      n: 5,
      cost: 0,
      first: old,
      last: old + 3,
    },
    {
      name: "*",
      user: "bob@x.test",
      k: "",
      n: 2,
      cost: 0,
      first: old + 4,
      last: old + 6,
    },
    {
      name: "agent_connected",
      user: "bob@x.test",
      k: "",
      n: 1,
      cost: 0,
      first: old + 4,
      last: old + 4,
    },
    {
      name: "classify",
      user: "",
      k: "m1",
      n: 2,
      cost: 0.75,
      first: old,
      last: old + 5,
    },
    {
      name: "digest_mail",
      user: "ana@x.test",
      k: "",
      n: 1,
      cost: 0,
      first: old + 3,
      last: old + 3,
    },
    {
      name: "login",
      user: "ana@x.test",
      k: "email",
      n: 1,
      cost: 0,
      first: old + 2,
      last: old + 2,
    },
    {
      name: "login",
      user: "ana@x.test",
      k: "google",
      n: 2,
      cost: 0,
      first: old,
      last: old + 1,
    },
  ]);
  // The readers see old and new together.
  expect(db.query(LOGINS_SQL).all("ana@x.test")).toEqual([
    { method: "email", last: old + 2, n: 1 },
    { method: "google", last: now - DAY, n: 3 },
  ]);
  expect(db.query(DIGEST_LAST_SQL).get("ana@x.test")).toEqual({ ts: old + 3 });
  expect(db.query(DIGEST_LAST_SQL).get("nobody@x.test")).toEqual({ ts: 0 });

  // A second run folds into the same rows.
  add("login", "ana@x.test", { method: "google" }, old + 7);
  expect(await pruneEvents(env, now)).toBe(1);
  expect(
    db
      .query(
        `SELECT n, last FROM event_totals WHERE name = 'login' AND k = 'google'`,
      )
      .get(),
  ).toEqual({ n: 3, last: old + 7 });
  expect(await pruneEvents(env, now)).toBe(0);
});

test("one run deletes at most EVENTS_PRUNE_BATCHES batches", async () => {
  const { db, env, add } = d1();
  const now = Date.UTC(2026, 11, 10);
  const old = now - (EVENTS_KEEP_DAYS + 1) * DAY;
  db.exec("BEGIN");
  for (let i = 0; i < 2000 * 25 + 10; i++) add("pageview", null, null, old + i);
  db.exec("COMMIT");
  expect(await pruneEvents(env, now)).toBe(50_000);
  expect(await pruneEvents(env, now)).toBe(10);
});

test("a batch reads only its id range, not every old row", async () => {
  const { db, env, add, queries } = d1();
  const now = Date.UTC(2026, 11, 10);
  for (let i = 0; i < 300; i++)
    add(
      ["login", "pageview", "classify"][i % 3]!,
      `u${i % 7}`,
      { method: "x" },
      i,
    );
  db.exec("ANALYZE");
  await pruneEvents(env, now);
  const batch = [...queries].filter((q) => q.includes("?3"));
  expect(batch).toHaveLength(5);
  for (const q of batch) {
    const plan = db
      .query(`EXPLAIN QUERY PLAN ${q}`)
      .all(1, 2, 3)
      .map((r) => (r as { detail: string }).detail);
    expect(plan.some((d) => d.includes("INTEGER PRIMARY KEY"))).toBe(true);
    expect(plan.some((d) => /USING (COVERING )?INDEX/.test(d))).toBe(false);
  }
});
