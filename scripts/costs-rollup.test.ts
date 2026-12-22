// The costs report (src/costs.ts) reads the AI spend's rollup per UTC day and call_recorded on its index, not every
// cost event and router decision of the two windows: the same report as the two scans it had before (2026-12-22,
// "D1 DB is overloaded" after the report room opened), and a stored result that N isolates do not recompute.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { AI_SPEND_SCHEMA, type StoreDb } from "../src/aiSpendStore";
import { costRows, costsFresh, costsReport } from "../src/costs";
import { EVENT_TOTALS_SCHEMA } from "../src/eventTotals";
import { CostsReport } from "../shared/schemas";
import type { Env } from "../src/index";

const DAY = 86_400_000;
const NAMES = ["grade", "classify", "home_route", "call_recorded", "pageview"];

function d1(db: Database): StoreDb & { queries: string[] } {
  const queries: string[] = [];
  const bound = (sql: string, args: (string | number | null)[]) => ({
    sql,
    args,
    all: async <T>() => (queries.push(sql), { results: db.query(sql).all(...args) as T[] }),
    first: async <T>() => (queries.push(sql), (db.query(sql).get(...args) as T | null) ?? null),
    run: async () => (queries.push(sql), { meta: { changes: db.query(sql).run(...args).changes } }),
  });
  return {
    queries,
    prepare: (sql) => ({ bind: (...values) => bound(sql, values as (string | number | null)[]) }),
    batch: async (statements) => {
      const all = statements as unknown as { sql: string; args: (string | number | null)[] }[];
      db.transaction(() => {
        for (const s of all) db.query(s.sql).run(...s.args);
      })();
      return [];
    },
  };
}

/** Events every 3 hours for 70 days before `to`: cost events with and without a model or cost, call_recorded with
 *  minutes, events that do not count, and router decisions. `cost` gives each row's cost. */
function seeded(to: number, cost: (i: number) => number | undefined) {
  const db = new Database(":memory:");
  db.run(`CREATE TABLE events (id INTEGER PRIMARY KEY, name TEXT NOT NULL, path TEXT, visitor TEXT, country TEXT, user TEXT, dims TEXT, ts INTEGER NOT NULL)`);
  db.run(`CREATE INDEX events_name_ts ON events (name, ts)`);
  db.run(`CREATE TABLE router_log (book_id TEXT, msg_id INTEGER, email TEXT, arm TEXT, decision TEXT, why TEXT, source TEXT, reply_id INTEGER, ms INTEGER, cost REAL, text TEXT, ts INTEGER, PRIMARY KEY (book_id, msg_id, email))`);
  db.run(EVENT_TOTALS_SCHEMA);
  for (const q of AI_SPEND_SCHEMA) db.run(q);
  let i = 0;
  for (let ts = to - 70 * DAY; ts < to; ts += 3 * 3600_000, i++) {
    const name = NAMES[i % NAMES.length]!;
    const c = cost(i);
    const dims = i % 11 === 0 ? null : JSON.stringify({ model: i % 4 ? `m${i % 3}` : undefined, cost: c, minutes: name === "call_recorded" ? i % 17 : undefined });
    db.run(`INSERT INTO events (name, dims, ts) VALUES (?, ?, ?)`, [name, dims, ts]);
    db.run(`INSERT INTO router_log (book_id, msg_id, email, arm, cost, ts) VALUES ('b', ?, 'e', ?, ?, ?)`, [i, i % 3 ? "llm" : "rule", c ?? null, ts]);
  }
  return db;
}

/** The reads before the rollup (src/costs.ts until 2026-12-22): every cost event and router decision since `from`. */
async function scans(db: StoreDb, from: number) {
  const names = ["grade", "waits", "embed_check", "suggest_check", "classify", "home_route", "reminder_parse", "mention_mail", "mention_mail_preview", "call_recorded"];
  const ev = await db
    .prepare(
      `SELECT CAST(ts / ${DAY} AS INTEGER) AS d, name, count(*) AS n, sum(coalesce(json_extract(dims, '$.cost'), 0)) AS cost,
       sum(coalesce(json_extract(dims, '$.minutes'), 0)) AS minutes FROM events WHERE name IN (${names.map(() => "?").join(",")}) AND ts >= ? GROUP BY d, name`,
    )
    .bind(...names, from)
    .all<{ d: number; name: string; n: number; cost: number; minutes: number }>();
  const router = await db
    .prepare(`SELECT CAST(ts / ${DAY} AS INTEGER) AS d, count(*) AS n, sum(coalesce(cost, 0)) AS cost FROM router_log WHERE ts >= ? GROUP BY d`)
    .bind(from)
    .all<{ d: number; n: number; cost: number }>();
  return { ev: ev.results, router: router.results };
}

const NOW = Date.UTC(2026, 11, 22, 13, 30);
const round = <T extends { cost: number }>(rows: T[]) => rows.map((r) => ({ ...r, cost: Math.round(r.cost * 1e9) / 1e9 }));

test("the rollup gives the same rows as the scans, as days pass and the rollup moves", async () => {
  const db = d1(seeded(NOW + 3 * DAY, (i) => (i % 5 ? 0.001 * (i % 13) : undefined)));
  for (const now of [NOW, NOW + 30 * 60_000, NOW + DAY, NOW + 2 * DAY + 3 * 3600_000])
    for (const window of [7, 30]) {
      const from = Math.floor(now / DAY) * DAY - (2 * window - 1) * DAY;
      const live = await scans(db, from);
      const next = await costRows(db, from, now);
      expect(next.ev.map(({ d, name, n, minutes }) => ({ d, name, n, minutes }))).toEqual(live.ev.map(({ d, name, n, minutes }) => ({ d, name, n, minutes })));
      expect(round(next.ev)).toEqual(round(live.ev));
      expect(round(next.router)).toEqual(round(live.router));
    }
});

test("the report is the same as before, field for field", async () => {
  // Costs in 1/64 so sums are exact in any order: the report must be identical, not close.
  const db = d1(seeded(NOW, (i) => (i % 5 ? (i % 9) / 64 : undefined)));
  for (const window of [7, 14, 30] as const) {
    const before = await costsFresh({ DB: db }, window, NOW, scans);
    const after = await costsFresh({ DB: db }, window, NOW);
    expect(after).toEqual(before);
    const models = after.branches.find((b) => b.id === "models")!.leaves;
    expect(models.map((l) => l.id).sort()).toEqual(["call_summary", "classify", "grade", "home_route", "router"]);
    expect(after.branches[0]!.leaves.find((l) => l.id === "recorder")!.units.some((n) => (n ?? 0) > 0)).toBe(true);
  }
});

test("GET /api/metrics/costs's report: one recompute for N isolates, then one stored row and no scan", async () => {
  const db = d1(seeded(NOW, (i) => (i % 5 ? 0.001 * (i % 13) : undefined)));
  const env = { DB: db } as unknown as Env;
  const reports = await Promise.all(Array.from({ length: 5 }, () => costsReport(env, 30, NOW)));
  for (const r of reports) {
    expect(CostsReport.safeParse(r).success).toBe(true);
    expect(r).toEqual(reports[0]!);
  }
  // costsReport joins the calls in one isolate; a later call reads the stored result.
  db.queries.length = 0;
  const again = await costsReport(env, 30, NOW);
  expect(again).toEqual(reports[0]!);
  expect(db.queries.some((q) => /FROM (events|router_log|spend_days)/.test(q))).toBe(false);
});
