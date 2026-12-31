// The AI spend's storage (src/aiSpendStore.ts): N isolates with a cold cache cost one recompute, and the rollup per UTC
// day gives the same totals as reading every cost event and router decision (the query before it).
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import {
  AI_SPEND_SCHEMA,
  ROLLUP_GRACE,
  ROUTER,
  rollSpend,
  sharedReport,
  spendRows,
  type StoreDb,
} from "../src/aiSpendStore";
import { EVENT_TOTALS_SCHEMA } from "../src/eventTotals";

const DAY = 86_400_000;
const NAMES = ["grade", "waits", "classify"];

/** D1 over bun:sqlite. Each call yields first, so concurrent callers interleave as across isolates; a batch is one
 *  transaction. */
function d1(db: Database): StoreDb & { queries: string[] } {
  const queries: string[] = [];
  const tick = () => new Promise((r) => setTimeout(r, 1));
  const prepare = (sql: string) => ({
    bind: (...values: unknown[]) => {
      const args = values as (string | number | null)[];
      return {
        sql,
        args,
        all: async <T>() => {
          await tick();
          queries.push(sql);
          return { results: db.query(sql).all(...args) as T[] };
        },
        first: async <T>() => {
          await tick();
          queries.push(sql);
          return (db.query(sql).get(...args) as T | null) ?? null;
        },
        run: async () => {
          await tick();
          queries.push(sql);
          return { meta: { changes: db.query(sql).run(...args).changes } };
        },
      };
    },
  });
  return {
    queries,
    prepare,
    batch: async (statements) => {
      await tick();
      const all = statements as unknown as {
        sql: string;
        args: (string | number | null)[];
      }[];
      db.transaction(() => {
        for (const s of all) db.query(s.sql).run(...s.args);
      })();
      return [];
    },
  };
}

function seeded() {
  const db = new Database(":memory:");
  db.run(
    `CREATE TABLE events (id INTEGER PRIMARY KEY, name TEXT NOT NULL, path TEXT, visitor TEXT, country TEXT, user TEXT, dims TEXT, ts INTEGER NOT NULL)`,
  );
  db.run(`CREATE INDEX events_name_ts ON events (name, ts)`);
  db.run(`CREATE INDEX events_ts ON events (ts)`);
  db.run(
    `CREATE TABLE router_log (book_id TEXT, msg_id INTEGER, email TEXT, arm TEXT, decision TEXT, why TEXT, source TEXT, reply_id INTEGER, ms INTEGER, cost REAL, text TEXT, ts INTEGER, PRIMARY KEY (book_id, msg_id, email))`,
  );
  db.run(EVENT_TOTALS_SCHEMA);
  for (const q of AI_SPEND_SCHEMA) db.run(q);
  return db;
}

const T0 = Date.UTC(2026, 11, 20, 12);
let msg = 0;
/** Cost events and router decisions every 2 hours from `from` to `to`, and other events that do not count. */
function add(db: Database, from: number, to: number) {
  for (let ts = from, i = 0; ts < to; ts += 2 * 3600_000, i++) {
    const name = NAMES[i % 3]!;
    const dims =
      i % 7 === 0
        ? null
        : JSON.stringify({
            model: i % 5 === 0 ? undefined : `m${i % 2}`,
            cost: i % 4 === 0 ? undefined : 0.001 * (i % 13),
          });
    db.run(`INSERT INTO events (name, dims, ts) VALUES (?, ?, ?)`, [
      name,
      dims,
      ts,
    ]);
    db.run(
      `INSERT INTO events (name, dims, ts) VALUES ('pageview', '{"cost": 5}', ?)`,
      [ts],
    );
    db.run(
      `INSERT INTO router_log (book_id, msg_id, email, arm, cost, ts) VALUES ('b', ?, 'e', ?, ?, ?)`,
      [msg++, i % 3 === 0 ? "rule" : "llm", i % 2 ? 0.002 : null, ts],
    );
  }
}
/** The retention cron (src/eventRetention.ts): events older than `cutoff` folded into event_totals, then deleted. */
function prune(db: Database, cutoff: number) {
  db.run(
    `INSERT INTO event_totals (name, user, k, n, cost, first, last)
     SELECT name, '', coalesce(json_extract(dims, '$.model'), ''), count(*), sum(coalesce(json_extract(dims, '$.cost'), 0)), min(ts), max(ts)
     FROM events WHERE ts < ? AND name IN ('grade', 'waits', 'classify') GROUP BY name, 3
     ON CONFLICT (name, user, k) DO UPDATE SET n = n + excluded.n, cost = cost + excluded.cost, first = min(first, excluded.first), last = max(last, excluded.last)`,
    [cutoff],
  );
  db.run(`DELETE FROM events WHERE ts < ?`, [cutoff]);
}

type Totals = Record<string, { n: number; cost: number; first: number | null }>;
const round = (t: Totals) =>
  Object.fromEntries(
    Object.entries(t)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => [k, { ...v, cost: Math.round(v.cost * 1e9) / 1e9 }]),
  );
/** The totals as the query before the rollup read them: every live event, event_totals, all of router_log. */
function before(db: Database): Totals {
  const out: Totals = {};
  const marks = NAMES.map(() => "?").join(",");
  for (const r of db
    .query(
      `SELECT name, model, sum(n) AS n, sum(cost) AS cost, min(first) AS first FROM (
       SELECT name, coalesce(json_extract(dims, '$.model'), '') AS model, count(*) AS n, sum(coalesce(json_extract(dims, '$.cost'), 0)) AS cost, min(ts) AS first FROM events WHERE name IN (${marks}) GROUP BY name, model
       UNION ALL SELECT name, k AS model, n, cost, first FROM event_totals WHERE user = '' AND name IN (${marks})
     ) GROUP BY name, model`,
    )
    .all(...NAMES, ...NAMES) as {
    name: string;
    model: string;
    n: number;
    cost: number;
    first: number;
  }[])
    out[`${r.name}/${r.model}`] = { n: r.n, cost: r.cost, first: r.first };
  for (const r of db
    .query(
      `SELECT arm, count(*) AS n, sum(coalesce(cost, 0)) AS cost, min(ts) AS first FROM router_log GROUP BY arm`,
    )
    .all() as { arm: string; n: number; cost: number; first: number }[])
    out[`${ROUTER}/${r.arm}`] = { n: r.n, cost: r.cost, first: r.first };
  return round(out);
}
async function after(db: Database, now: number): Promise<Totals> {
  const out: Totals = {};
  for (const r of await spendRows(d1(db), NAMES, now)) {
    const k = `${r.name}/${r.k}`;
    const o = (out[k] ??= { n: 0, cost: 0, first: null });
    o.n += r.n;
    o.cost += r.cost;
    if (r.first != null)
      o.first = o.first == null ? r.first : Math.min(o.first, r.first);
  }
  return round(out);
}

describe("sharedReport", () => {
  test("N isolates with no stored result: one recompute, the same result for all", async () => {
    const db = d1(seeded());
    let runs = 0;
    const compute = async () => {
      runs++;
      await new Promise((r) => setTimeout(r, 30));
      return { total: 42, run: runs };
    };
    const got = await Promise.all(
      Array.from({ length: 30 }, () =>
        sharedReport(db, "ai_spend", compute, () => 600_000, {
          sleep: (ms) => new Promise((r) => setTimeout(r, ms / 50)),
        }),
      ),
    );
    expect(runs).toBe(1);
    expect(new Set(got.map((g) => JSON.stringify(g))).size).toBe(1);
    // Fresh: no recompute.
    await sharedReport(db, "ai_spend", compute, () => 600_000);
    expect(runs).toBe(1);
  });

  test("N isolates with a stale result: one recompute, after the response, and the stale one at once", async () => {
    const raw = seeded();
    const db = d1(raw);
    raw.run(
      `INSERT INTO report_state (k, v, until) VALUES ('ai_spend', '{"total":1}', ?)`,
      [Date.now() - 1],
    );
    let runs = 0;
    const later: Promise<unknown>[] = [];
    const compute = async () => {
      runs++;
      await new Promise((r) => setTimeout(r, 30));
      return { total: 2 };
    };
    const got = await Promise.all(
      Array.from({ length: 30 }, () =>
        sharedReport(db, "ai_spend", compute, () => 600_000, {
          waitUntil: (p) => later.push(p),
        }),
      ),
    );
    expect(got.every((g) => g.total === 1)).toBe(true);
    await Promise.all(later);
    expect(runs).toBe(1);
    expect(await sharedReport(db, "ai_spend", compute, () => 600_000)).toEqual({
      total: 2,
    });
  });

  test("nothing stored and a slow holder: the others wait or fail, and never compute at the same time", async () => {
    const raw = seeded();
    const db = d1(raw);
    // An isolate holds the lease and is still working.
    raw.run(`INSERT INTO report_state (k, lease) VALUES ('slow', ?)`, [
      Date.now() + 60_000,
    ]);
    let runs = 0;
    const ask = () =>
      sharedReport(
        db,
        "slow",
        async () => ++runs,
        () => 600_000,
        { sleep: () => Promise.resolve() },
      );
    await expect(ask()).rejects.toThrow("still being computed");
    expect(runs).toBe(0);
    // It is gone: its lease ends, and one of the others computes.
    raw.run(`UPDATE report_state SET lease = ?`, [Date.now() - 1]);
    expect(await Promise.all([ask(), ask(), ask()])).toEqual([1, 1, 1]);
  });

  test("a holder that fails: one of the calls that wait computes", async () => {
    const db = d1(seeded());
    let runs = 0;
    const compute = async () => {
      await new Promise((r) => setTimeout(r, 5));
      if (++runs === 1) throw new Error("boom");
      return runs;
    };
    const got = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        sharedReport(db, "k", compute, () => 600_000, {
          sleep: () => new Promise((r) => setTimeout(r, 3)),
        }),
      ),
    );
    expect(got.map((g) => g.status).sort()).toEqual([
      "fulfilled",
      "fulfilled",
      "fulfilled",
      "fulfilled",
      "rejected",
    ]);
    expect(runs).toBe(2);
  });

  test("a failed recompute frees the lease", async () => {
    const db = d1(seeded());
    await expect(
      sharedReport(
        db,
        "k",
        async () => {
          throw new Error("boom");
        },
        () => 1000,
      ),
    ).rejects.toThrow("boom");
    expect(
      await sharedReport(
        db,
        "k",
        async () => 7,
        () => 1000,
      ),
    ).toBe(7);
  });
});

describe("rollSpend", () => {
  test("the rollup gives the same totals as every row, as days pass and the cron prunes", async () => {
    const db = seeded();
    // Folded before the rollup existed.
    add(db, T0 - 120 * DAY, T0 - 100 * DAY);
    prune(db, T0 - 95 * DAY);
    add(db, T0 - 100 * DAY, T0);
    const want0 = before(db);
    expect(Object.keys(want0).length).toBeGreaterThan(6);
    expect(await after(db, T0)).toEqual(want0);
    // Five days later, with new rows and a prune of rows that the rollup already has.
    for (let d = 1; d <= 5; d++) {
      add(db, T0 + (d - 1) * DAY, T0 + d * DAY);
      prune(db, T0 + d * DAY - 91 * DAY);
      // The query before could still read what the cron had folded (event_totals); so can the rollup.
      expect(await after(db, T0 + d * DAY)).toEqual(before(db));
    }
  });

  test("isolates that roll the same days at once add them once", async () => {
    const db = seeded();
    add(db, T0 - 10 * DAY, T0);
    await rollSpend(d1(db), NAMES, T0 - 3 * DAY);
    add(db, T0, T0 + 3 * DAY);
    const now = T0 + 3 * DAY;
    await Promise.all(
      Array.from({ length: 10 }, () => rollSpend(d1(db), NAMES, now)),
    );
    expect(await after(db, now)).toEqual(before(db));
    const until = (
      db
        .query(`SELECT until FROM report_state WHERE k = 'spend_rollup'`)
        .get() as {
        until: number;
      }
    ).until;
    expect(until).toBe(Math.floor((now - ROLLUP_GRACE) / DAY) * DAY);
  });

  test("a report reads the rollup and the live rows by index", async () => {
    const raw = seeded();
    add(raw, T0 - 30 * DAY, T0);
    const db = d1(raw);
    await spendRows(db, NAMES, T0);
    const read = db.queries.at(-1)!;
    const plan = (
      raw.query(`EXPLAIN QUERY PLAN ${read}`).all(T0 - DAY, ...NAMES) as {
        detail: string;
      }[]
    )
      .map((r) => r.detail)
      .join("\n");
    expect(plan).toContain("SCAN spend_days");
    expect(plan).toMatch(
      /SEARCH events USING INDEX events_name_ts \(name=\? AND ts>\?\)/,
    );
    expect(plan).toMatch(
      /SEARCH router_log USING (COVERING )?INDEX router_log_ts \(ts>\?\)/,
    );
    expect(plan).not.toMatch(/SCAN (events|router_log)\b/);
    // A UTC day rolls up into one row per event and model.
    const days = raw.query(`SELECT count(*) AS n FROM spend_days`).get() as {
      n: number;
    };
    expect(days.n).toBeLessThan(31 * 10);
  });
});
