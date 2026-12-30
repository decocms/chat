// Retention of the D1 `events` table (Gimenes, Dec 2026: the table only grew). The cron (src/index.ts scheduled)
// deletes rows older than EVENTS_KEEP_DAYS, in batches of EVENTS_PRUNE_BATCH (by id), at most EVENTS_PRUNE_BATCHES a run.
// EVENTS_KEEP_DAYS covers the longest window that reads `events` (the admin traffic and the agents' last use: 90 days).
// What some readers need for all time is folded into `event_totals` in the same transaction that deletes the rows:
// - login (per person and method: count, last): GET /api/me/logins.
// - the cost events (COST_EVENTS, per event and model: count, cost, first): the AI spend's totals before its rollup
//   (src/aiSpendStore.ts reads them once, when the rollup starts).
// - digest_mail (per person: last): the catch-up e-mail sends only what is new since the last one.
// - agent_connected and '*' (any event; per person: last): the admin's newest people, "last seen".
import { COST_EVENTS } from "./costEvents";
import { EVENT_TOTALS_SCHEMA } from "./eventTotals";
export { EVENT_TOTALS_SCHEMA };

const DAY = 86_400_000;
export const EVENTS_KEEP_DAYS = 91;
export const EVENTS_PRUNE_BATCH = 2000;
export const EVENTS_PRUNE_BATCHES = 25;


const FOLD_END = `ON CONFLICT (name, user, k) DO UPDATE SET n = n + excluded.n, cost = cost + excluded.cost,
  first = min(coalesce(first, excluded.first), excluded.first), last = max(coalesce(last, excluded.last), excluded.last)`;
/** The batch's rows: older than ?1 with an id in [?2, ?3] (the batch's edges, read before the transaction). The `+`
 *  keeps SQLite on the rowid range: without it, it picks the ts, name or user index and reads every old row. */
const BATCH = `id BETWEEN ?2 AND ?3 AND +ts < ?1`;
const COSTS = Object.keys(COST_EVENTS)
  .map((n) => `'${n}'`)
  .join(", ");
const FOLDS = [
  `INSERT INTO event_totals (name, user, k, n, cost, first, last)
   SELECT 'login', user, coalesce(json_extract(dims, '$.method'), 'email'), count(*), 0, min(ts), max(ts) FROM events
   WHERE ${BATCH} AND +name = 'login' AND coalesce(user, '') != '' AND json_valid(coalesce(dims, '{}')) GROUP BY user, 3 ${FOLD_END}`,
  `INSERT INTO event_totals (name, user, k, n, cost, first, last)
   SELECT name, '', coalesce(json_extract(dims, '$.model'), ''), count(*), sum(coalesce(json_extract(dims, '$.cost'), 0)), min(ts), max(ts)
   FROM events WHERE ${BATCH} AND +name IN (${COSTS}) AND json_valid(coalesce(dims, '{}')) GROUP BY name, 3 ${FOLD_END}`,
  `INSERT INTO event_totals (name, user, k, n, cost, first, last)
   SELECT name, user, '', count(*), 0, min(ts), max(ts) FROM events
   WHERE ${BATCH} AND +name IN ('digest_mail', 'agent_connected') AND coalesce(user, '') != '' GROUP BY name, user ${FOLD_END}`,
  `INSERT INTO event_totals (name, user, k, n, cost, first, last)
   SELECT '*', user, '', count(*), 0, min(ts), max(ts) FROM events WHERE ${BATCH} AND coalesce(user, '') != '' GROUP BY user ${FOLD_END}`,
];

type Db = Pick<D1Database, "prepare" | "batch">;
/** One cron run: up to EVENTS_PRUNE_BATCHES batches; each folds its rows into event_totals and deletes them in one
 *  transaction (a D1 batch). Returns the rows deleted. */
export async function pruneEvents(env: { DB: Db }, now = Date.now()) {
  const cutoff = now - EVENTS_KEEP_DAYS * DAY;
  let deleted = 0;
  for (let i = 0; i < EVENTS_PRUNE_BATCHES; i++) {
    // The batch's edges: the lowest ids among the old rows (ids grow with time, so they come first).
    const edge = await env.DB.prepare(
      `SELECT min(id) AS lo, max(id) AS hi FROM (SELECT id FROM events WHERE +ts < ? ORDER BY id LIMIT ${EVENTS_PRUNE_BATCH})`,
    )
      .bind(cutoff)
      .first<{ lo: number | null; hi: number | null }>();
    if (edge?.lo == null || edge.hi == null) break;
    const r = await env.DB.batch([
      ...FOLDS.map((q) => env.DB.prepare(q).bind(cutoff, edge.lo, edge.hi)),
      env.DB.prepare(`DELETE FROM events WHERE ${BATCH}`).bind(cutoff, edge.lo, edge.hi),
    ]);
    const n = r[r.length - 1]?.meta.changes ?? 0;
    deleted += n;
    if (!n) break;
  }
  return deleted;
}

