// Product data that used to be read from the metrics (`events` and `event_totals`): the sign-in list, the last times of
// a person (catch-up e-mail, agent use, agent connected, last seen), the daily cap of mention e-mails and what the agents
// report (MCP report_issue) and the
// models' cost per day. track() (src/track.ts) writes these rows with the event, in one transaction. No imports
// from the Worker: track() reads this.
import { COST_EVENTS } from "./costEvents";
//
// TEMPORARY: each reader also reads the old rows and compares (`checked`). The follow-up of the pull request that added
// this file removes the old reads and `checked`, after the backfill ran two times, the direct SQL comparison in that pull
// request gives 0, and the log shows no difference for a week.

/** What the models cost per UTC day, event and model (k): COST_EVENTS and CALL_RECORDED (with its minutes). For all time;
 *  day -1 holds what was before the days were kept (src/aiSpendStore.ts). */
export const COST_DAYS_SCHEMA = `CREATE TABLE IF NOT EXISTS cost_days (day INTEGER NOT NULL, name TEXT NOT NULL, k TEXT NOT NULL, n INTEGER NOT NULL,
  cost REAL NOT NULL, minutes REAL NOT NULL DEFAULT 0, first INTEGER, PRIMARY KEY (day, name, k))`;
export const CALL_RECORDED = "call_recorded";

export const PRODUCT_SCHEMA = [
  // GET /api/me/logins: how many times, and when last, by method.
  `CREATE TABLE IF NOT EXISTS sign_ins (email TEXT NOT NULL, method TEXT NOT NULL, n INTEGER NOT NULL, last INTEGER NOT NULL, PRIMARY KEY (email, method))`,
  // One time per person and kind (LAST).
  `CREATE TABLE IF NOT EXISTS person_last (email TEXT NOT NULL, what TEXT NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY (email, what))`,
  // The mention e-mails of the last day (src/book.ts MAIL_DAY_MAX); the cron deletes older rows.
  `CREATE TABLE IF NOT EXISTS mention_mails (email TEXT NOT NULL, ts INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS mention_mails_email ON mention_mails (email, ts)`,
  // The product report's list (src/reports.ts issuesLine); the cron keeps ISSUES_KEEP_DAYS. `what` stays empty for a
  // Sala privada (shared/privateRoom.ts).
  `CREATE TABLE IF NOT EXISTS agent_issues (id INTEGER PRIMARY KEY, user TEXT, kind TEXT NOT NULL, book_id TEXT, message_id INTEGER, model TEXT, client TEXT, what TEXT NOT NULL, ts INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS agent_issues_ts ON agent_issues (ts)`,
  COST_DAYS_SCHEMA,
];

/** As long as `events` kept the same text (src/eventRetention.ts). */
export const ISSUES_KEEP_DAYS = 91;

/** person_last: how far (ms) each time may be behind, so a busy person does not write a row per event. */
export const LAST = { digest_mail: 0, agent_connected: 0, agent_call: 60_000, seen: 3600_000 } as const;
export type LastKind = keyof typeof LAST;

export type Write = { sql: string; binds: (string | number | null)[] };

export const lastWrite = (email: string, what: LastKind, ts: number): Write => ({
  sql: `INSERT INTO person_last (email, what, ts) VALUES (?1, ?2, ?3)
        ON CONFLICT (email, what) DO UPDATE SET ts = excluded.ts WHERE excluded.ts > ts AND excluded.ts >= ts + ?4`,
  binds: [email, what, ts, LAST[what]],
});

/** What the event `name` (of the person `email`, when it has one) writes besides its `events` row. */
export function productWrites(name: string, email: string | null | undefined, dims: Record<string, unknown>, ts: number): Write[] {
  const writes: Write[] = [];
  if (Object.hasOwn(COST_EVENTS, name) || name === CALL_RECORDED) {
    const number = (key: string) => (typeof dims[key] === "number" && Number.isFinite(dims[key]) ? dims[key] : 0);
    writes.push({
      sql: `INSERT INTO cost_days (day, name, k, n, cost, minutes, first) VALUES (?1, ?2, ?3, 1, ?4, ?5, ?6)
            ON CONFLICT (day, name, k) DO UPDATE SET n = n + 1, cost = cost + excluded.cost, minutes = minutes + excluded.minutes,
            first = min(coalesce(first, excluded.first), excluded.first)`,
      binds: [Math.floor(ts / 86_400_000), name, typeof dims.model === "string" ? dims.model : "", number("cost"), number("minutes"), ts],
    });
  }
  if (!email) return writes;
  writes.push(lastWrite(email, "seen", ts));
  if (name === "digest_mail" || name === "agent_connected" || name === "agent_call") writes.push(lastWrite(email, name, ts));
  if (name === "login")
    writes.push({
      sql: `INSERT INTO sign_ins (email, method, n, last) VALUES (?1, ?2, 1, ?3)
            ON CONFLICT (email, method) DO UPDATE SET n = n + 1, last = max(last, excluded.last)`,
      binds: [email, typeof dims.method === "string" ? dims.method : "email", ts],
    });
  if (name === "mention_mail") writes.push({ sql: `INSERT INTO mention_mails (email, ts) VALUES (?1, ?2)`, binds: [email, ts] });
  if (name === "agent_issue") {
    const text = (key: string) => (typeof dims[key] === "string" ? dims[key] : "");
    writes.push({
      sql: `INSERT INTO agent_issues (user, kind, book_id, message_id, model, client, what, ts) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      binds: [email, text("kind") || "other", text("book"), typeof dims.message_id === "number" ? dims.message_id : null, text("model"), text("client"), text("what"), ts],
    });
  }
  return writes;
}

export const SIGN_INS_SQL = `SELECT method, last, n FROM sign_ins WHERE email = ?1 ORDER BY method`;
export const LAST_SQL = `SELECT ts FROM person_last WHERE email = ?1 AND what = ?2`;
export const MENTION_MAILS_SQL = `SELECT count(*) AS n FROM mention_mails WHERE email = ?1 AND ts > ?2`;

/** Deletes the mention e-mails that no cap counts any more, and the old reports of the agents. */
export const pruneProductData = (db: Pick<D1Database, "prepare" | "batch">, now = Date.now()) =>
  db.batch([
    db.prepare(`DELETE FROM mention_mails WHERE ts < ?`).bind(now - 2 * 86_400_000),
    db.prepare(`DELETE FROM agent_issues WHERE ts < ?`).bind(now - ISSUES_KEEP_DAYS * 86_400_000),
  ]);

/** True when person_last says the same as the events: 0 = never, and it may be behind by less than LAST[what]. */
export const sameLast = (what: LastKind, now: number, old: number) =>
  now === old || (now > 0 && old > now && old - now < LAST[what]);

/** The new value when it agrees with the old one; else a log line (never who) and the old one, which is still whole. */
export function checked<T>(what: string, now: T, old: T, same: boolean): T {
  if (same) return now;
  console.warn("product data differs", { what });
  return old;
}

export type Issue = { ts: number; kind: string; model: string; what: string };
/** The same reports: a `what` that the table keeps empty (a Sala privada), or that the event cut at 512 characters of
 *  JSON, is no difference. */
export const sameIssues = (now: Issue[], old: Issue[]) =>
  now.length === old.length &&
  now.every((x, i) => {
    const o = old[i]!;
    return x.ts === o.ts && x.kind === o.kind && x.model === o.model && (!x.what || x.what.startsWith(o.what.replace(/…$/, "")));
  });

type CostRow = { n: number; cost: number; first?: number | null; minutes?: number };
/** The same rows by key. A cost is a sum of floats, added in another order: it may differ in the last digits. */
export function sameCosts<T extends CostRow>(now: T[], old: T[], key: (row: T) => string) {
  const was = new Map(old.map((r) => [key(r), r]));
  return (
    now.length === old.length &&
    now.every((r) => {
      const o = was.get(key(r));
      return (
        !!o && o.n === r.n && (o.first ?? null) === (r.first ?? null) && (o.minutes ?? 0) === (r.minutes ?? 0) &&
        Math.abs(o.cost - r.cost) <= 1e-9 * Math.max(1, Math.abs(o.cost))
      );
    })
  );
}
