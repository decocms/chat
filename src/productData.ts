// Product data about people that used to be read from the metrics (`events` and `event_totals`): the sign-in list, the
// last times (catch-up e-mail, agent use, agent connected, last seen) and the daily cap of mention e-mails. track()
// (src/track.ts) writes these rows with the event, in one transaction. No imports from the Worker: track() reads this.
//
// TEMPORARY: each reader also reads the old rows and compares (`checked`). The follow-up of the pull request that added
// this file removes the old reads and `checked`, after the backfill ran two times, the direct SQL comparison in that pull
// request gives 0, and the log shows no difference for a week.

export const PRODUCT_SCHEMA = [
  // GET /api/me/logins: how many times, and when last, by method.
  `CREATE TABLE IF NOT EXISTS sign_ins (email TEXT NOT NULL, method TEXT NOT NULL, n INTEGER NOT NULL, last INTEGER NOT NULL, PRIMARY KEY (email, method))`,
  // One time per person and kind (LAST).
  `CREATE TABLE IF NOT EXISTS person_last (email TEXT NOT NULL, what TEXT NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY (email, what))`,
  // The mention e-mails of the last day (src/book.ts MAIL_DAY_MAX); the cron deletes older rows.
  `CREATE TABLE IF NOT EXISTS mention_mails (email TEXT NOT NULL, ts INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS mention_mails_email ON mention_mails (email, ts)`,
];

/** person_last: how far (ms) each time may be behind, so a busy person does not write a row per event. */
export const LAST = { digest_mail: 0, agent_connected: 0, agent_call: 60_000, seen: 3600_000 } as const;
export type LastKind = keyof typeof LAST;

export type Write = { sql: string; binds: (string | number | null)[] };

export const lastWrite = (email: string, what: LastKind, ts: number): Write => ({
  sql: `INSERT INTO person_last (email, what, ts) VALUES (?1, ?2, ?3)
        ON CONFLICT (email, what) DO UPDATE SET ts = excluded.ts WHERE excluded.ts > ts AND excluded.ts >= ts + ?4`,
  binds: [email, what, ts, LAST[what]],
});

/** What the event `name` of the person `email` writes besides its `events` row. */
export function productWrites(name: string, email: string | null | undefined, dims: Record<string, unknown>, ts: number): Write[] {
  if (!email) return [];
  const writes = [lastWrite(email, "seen", ts)];
  if (name === "digest_mail" || name === "agent_connected" || name === "agent_call") writes.push(lastWrite(email, name, ts));
  if (name === "login")
    writes.push({
      sql: `INSERT INTO sign_ins (email, method, n, last) VALUES (?1, ?2, 1, ?3)
            ON CONFLICT (email, method) DO UPDATE SET n = n + 1, last = max(last, excluded.last)`,
      binds: [email, typeof dims.method === "string" ? dims.method : "email", ts],
    });
  if (name === "mention_mail") writes.push({ sql: `INSERT INTO mention_mails (email, ts) VALUES (?1, ?2)`, binds: [email, ts] });
  return writes;
}

export const SIGN_INS_SQL = `SELECT method, last, n FROM sign_ins WHERE email = ?1 ORDER BY method`;
export const LAST_SQL = `SELECT ts FROM person_last WHERE email = ?1 AND what = ?2`;
export const MENTION_MAILS_SQL = `SELECT count(*) AS n FROM mention_mails WHERE email = ?1 AND ts > ?2`;

/** Deletes the mention e-mails that no cap counts any more. */
export const pruneMentionMails = (db: Pick<D1Database, "prepare">, now = Date.now()) =>
  db.prepare(`DELETE FROM mention_mails WHERE ts < ?`).bind(now - 2 * 86_400_000).run();

/** True when person_last says the same as the events: 0 = never, and it may be behind by less than LAST[what]. */
export const sameLast = (what: LastKind, now: number, old: number) =>
  now === old || (now > 0 && old > now && old - now < LAST[what]);

/** The new value when it agrees with the old one; else a log line (never who) and the old one, which is still whole. */
export function checked<T>(what: string, now: T, old: T, same: boolean): T {
  if (same) return now;
  console.warn("product data differs", { what });
  return old;
}
