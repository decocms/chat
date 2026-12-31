// The AI spend report's storage in D1 (src/reports.ts aiSpend): a rollup per UTC day, so a report reads a few thousand
// rows and not every cost event and router decision (~300k rows and ~1.6 s of D1 time per run on 2026-12-20), and one
// stored result that one isolate at a time recomputes (a lease), so N isolates with a cold cache cost one run, not N.
//
// spend_days: one row per UTC day, event and model (k), for the cost events (src/reports.ts COST_EVENTS); name 'router'
// with k = arm for router_log. Day -1 holds event_totals as it was when the rollup started (the events that the
// retention cron had already folded, src/eventRetention.ts). The rollup has every row with ts < report_state.until of
// 'spend_rollup'; the newer rows are read live. A past day does not change: events and router_log rows get ts = now
// when written, and a day is rolled up only ROLLUP_GRACE after it ends.
// report_state: 'spend_rollup' (until: the end of the rollup) and one row per stored result (v: its JSON, until: when
// it is stale, lease: until when an isolate recomputes it).

import { readD1 } from "./d1Read";

const DAY = 86_400_000;
export const ROLLUP_GRACE = 3600_000;
/** In src/index.ts SCHEMA, after router_log. */
export const AI_SPEND_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS spend_days (day INTEGER NOT NULL, name TEXT NOT NULL, k TEXT NOT NULL, n INTEGER NOT NULL,
    cost REAL NOT NULL, first INTEGER, PRIMARY KEY (day, name, k))`,
  `CREATE TABLE IF NOT EXISTS report_state (k TEXT PRIMARY KEY, until INTEGER, lease INTEGER, v TEXT)`,
  // The live part of router_log (ts >= the rollup's end), and each day's roll.
  `CREATE INDEX IF NOT EXISTS router_log_ts ON router_log (ts)`,
];
export const ROUTER = "router";

type Meta = { meta: { changes: number } };
type Bound = {
  all<T>(): Promise<{ results: T[] }>;
  first<T>(): Promise<T | null>;
  run(): Promise<Meta>;
};
type Stmt = { bind(...values: unknown[]): Bound };
/** The part of D1 used here (scripts/ai-spend-store.test.ts gives a bun:sqlite one). */
export type StoreDb = {
  prepare(sql: string): Stmt;
  batch(statements: Bound[]): Promise<unknown[]>;
};

export type SpendRow = {
  day: number;
  name: string;
  k: string;
  n: number;
  cost: number;
  first: number | null;
};

const UPSERT = `ON CONFLICT (day, name, k) DO UPDATE SET n = n + excluded.n, cost = cost + excluded.cost,
  first = min(coalesce(first, excluded.first), excluded.first)`;
const MODEL = `coalesce(json_extract(dims, '$.model'), '')`;
const COST = `sum(coalesce(json_extract(dims, '$.cost'), 0))`;

/** Roll up the days that ended ROLLUP_GRACE ago and are not rolled up yet; the first run rolls up all history. Each
 *  INSERT checks that the rollup's end is still the one read, in the same transaction that moves it, so two isolates
 *  that run at once never add the same rows. Returns the rollup's end. */
export async function rollSpend(
  db: StoreDb,
  names: readonly string[],
  now: number,
): Promise<number> {
  const until = Math.floor((now - ROLLUP_GRACE) / DAY) * DAY;
  const state = await db
    .prepare(`SELECT until FROM report_state WHERE k = 'spend_rollup'`)
    .bind()
    .first<{ until: number }>();
  if (state && state.until >= until) return state.until;
  const from = state?.until ?? null;
  // ?1 the old end (NULL the first time), ?2 the new end, ?3… the cost events.
  const marks = names.map((_, i) => `?${i + 3}`).join(",");
  const guard =
    from == null
      ? `NOT EXISTS (SELECT 1 FROM report_state WHERE k = 'spend_rollup')`
      : `(SELECT until FROM report_state WHERE k = 'spend_rollup') = ?1`;
  const range = (ts: string) =>
    from == null
      ? `(${ts} < ?2 OR ${ts} IS NULL)`
      : `${ts} >= ?1 AND ${ts} < ?2`;
  const day = `CAST(coalesce(ts, 0) / ${DAY} AS INTEGER)`;
  const all = [from, until, ...names],
    ends = [from, until];
  const statements: [string, unknown[]][] = [
    [
      `INSERT INTO spend_days (day, name, k, n, cost, first)
     SELECT ${day}, name, ${MODEL}, count(*), ${COST}, min(ts) FROM events
     WHERE name IN (${marks}) AND ${range("ts")} AND ${guard} GROUP BY 1, 2, 3 ${UPSERT}`,
      all,
    ],
    [
      `INSERT INTO spend_days (day, name, k, n, cost, first)
     SELECT ${day}, '${ROUTER}', coalesce(arm, ''), count(*), sum(coalesce(cost, 0)), min(ts) FROM router_log
     WHERE ${range("ts")} AND ${guard} GROUP BY 1, 3 ${UPSERT}`,
      ends,
    ],
    [
      `INSERT INTO report_state (k, until) VALUES ('spend_rollup', ?2) ON CONFLICT (k) DO UPDATE SET until = excluded.until
     WHERE until = ?1`,
      ends,
    ],
  ];
  if (from == null)
    statements.unshift([
      `INSERT INTO spend_days (day, name, k, n, cost, first)
       SELECT -1, name, k, n, cost, first FROM event_totals WHERE user = '' AND name IN (${marks}) AND ${guard} ${UPSERT}`,
      all,
    ]);
  await db.batch(statements.map(([q, a]) => db.prepare(q).bind(...a)));
  const after = await db
    .prepare(`SELECT until FROM report_state WHERE k = 'spend_rollup'`)
    .bind()
    .first<{ until: number }>();
  return after?.until ?? until;
}

/** Every rolled-up row and the live rows since the rollup's end, per UTC day (day -1: before the rollup). The live
 *  cost events are read on events_name_ts, the live router rows on router_log_ts. */
export async function spendRows(
  db: StoreDb,
  names: readonly string[],
  now: number,
): Promise<SpendRow[]> {
  const until = await rollSpend(db, names, now);
  const marks = names.map((_, i) => `?${i + 2}`).join(",");
  const day = `CAST(ts / ${DAY} AS INTEGER)`;
  return (
    await db
      .prepare(
        `SELECT day, name, k, n, cost, first FROM spend_days
         UNION ALL SELECT ${day}, name, ${MODEL}, count(*), ${COST}, min(ts) FROM events
           WHERE name IN (${marks}) AND ts >= ?1 GROUP BY 1, 2, 3
         UNION ALL SELECT ${day}, '${ROUTER}', coalesce(arm, ''), count(*), sum(coalesce(cost, 0)), min(ts) FROM router_log
           WHERE ts >= ?1 GROUP BY 1, 3`,
      )
      .bind(until, ...names)
      .all<SpendRow>()
  ).results;
}

/** The most bytes that a report puts in one value: D1 refuses a value of more than 2,000,000. A test sets it. */
export const D1_VALUE = { max: 1_900_000 };
export const fitsD1 = (text: string) =>
  new TextEncoder().encode(text).length <= D1_VALUE.max;

/** How long an isolate holds a recompute before another may take it over. The holder renews it while it works, so only
 *  an isolate that is gone loses it. */
export const LEASE_MS = 60_000;
const WAIT_MS = 60_000,
  POLL_MS = 500;

/**
 * A report stored in report_state under `key`, recomputed by one isolate at a time:
 * - fresh: the stored one (one D1 row);
 * - stale: the isolate that takes the lease recomputes it; with `waitUntil` the caller gets the stale one at once and
 *   the recompute runs after the response (stale-while-revalidate). The others get the stale one;
 * - none yet: the others wait for the holder's result. If the holder fails or is gone, one of them takes the lease. After
 *   WAIT_MS they fail: N isolates that compute the same report alone are what makes a slow D1 stop.
 * `ttl` says how long a result stays fresh (a result with a failed part can stay less).
 */
export async function sharedReport<T>(
  db: StoreDb,
  key: string,
  compute: () => Promise<T>,
  ttl: (value: T) => number,
  opts: {
    waitUntil?: (p: Promise<unknown>) => void;
    sleep?: (ms: number) => Promise<void>;
  } = {},
): Promise<T> {
  // Every statement here runs again when D1 is busy: a failure of one of them loses the report as a failed scan does.
  // The lease taken two times leaves this call as one that waits; the result stored two times is the same one.
  const read = () =>
    readD1(() =>
      db
        .prepare(`SELECT v, until, lease FROM report_state WHERE k = ?1`)
        .bind(key)
        .first<{
          v: string | null;
          until: number | null;
          lease: number | null;
        }>(),
    );
  /** The lease that this call holds (its end), or null. */
  const take = async () => {
    const mine = Date.now() + LEASE_MS;
    const won = await readD1(() =>
      db
        .prepare(
          `INSERT INTO report_state (k, lease) VALUES (?1, ?2)
           ON CONFLICT (k) DO UPDATE SET lease = excluded.lease WHERE coalesce(lease, 0) < ?3`,
        )
        .bind(key, mine, Date.now())
        .run(),
    );
    return won.meta.changes ? mine : null;
  };
  const run = async (mine: number) => {
    const beat = setInterval(() => {
      const next = Date.now() + LEASE_MS;
      db.prepare(
        `UPDATE report_state SET lease = ?3 WHERE k = ?1 AND lease = ?2`,
      )
        .bind(key, mine, next)
        .run()
        .then((r) => r.meta.changes && (mine = next))
        .catch(() => {});
    }, LEASE_MS / 4);
    try {
      const value = await compute();
      const text = JSON.stringify(value);
      // Too large to store: the lease is free again, and this caller still gets its report.
      const fits = fitsD1(text);
      if (!fits) console.error("Report too large to store", { key });
      await readD1(() =>
        db
          .prepare(
            `UPDATE report_state SET v = ?2, until = ?3, lease = NULL WHERE k = ?1`,
          )
          .bind(key, fits ? text : null, fits ? Date.now() + ttl(value) : null)
          .run(),
      );
      return value;
    } catch (error) {
      await db
        .prepare(
          `UPDATE report_state SET lease = NULL WHERE k = ?1 AND lease = ?2`,
        )
        .bind(key, mine)
        .run()
        .catch(() => {});
      throw error;
    } finally {
      clearInterval(beat);
    }
  };
  const row = await read();
  if (row?.v && (row.until ?? 0) > Date.now()) return JSON.parse(row.v) as T;
  const mine = await take();
  if (mine) {
    const fresh = run(mine);
    if (row?.v && opts.waitUntil) {
      opts.waitUntil(fresh.catch(() => {}));
      return JSON.parse(row.v) as T;
    }
    return fresh;
  }
  if (row?.v) return JSON.parse(row.v) as T;
  const sleep =
    opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  for (let waited = 0; waited < WAIT_MS; waited += POLL_MS) {
    await sleep(POLL_MS);
    const next = await read();
    if (next?.v) return JSON.parse(next.v) as T;
    if ((next?.lease ?? 0) >= Date.now()) continue;
    const free = await take();
    if (free) return run(free);
  }
  throw new Error(`Report ${key} is still being computed`);
}
