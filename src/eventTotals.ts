// `event_totals`: what the cron keeps of the `events` rows it deletes (src/eventRetention.ts), and the readers that
// add it to the rows still in `events`. No imports: the API routes and the digest read it.
export const EVENT_TOTALS_SCHEMA = `CREATE TABLE IF NOT EXISTS event_totals (name TEXT NOT NULL, user TEXT NOT NULL, k TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, cost REAL NOT NULL DEFAULT 0, first INTEGER, last INTEGER, PRIMARY KEY (name, user, k))`;

/** GET /api/me/logins: the person's (?1) sign-ins by method, with what the cron folded. */
export const LOGINS_SQL = `SELECT method, MAX(last) AS last, SUM(n) AS n FROM (
  SELECT COALESCE(json_extract(dims, '$.method'), 'email') AS method, MAX(ts) AS last, COUNT(*) AS n FROM events WHERE user = ?1 AND name = 'login' GROUP BY 1
  UNION ALL SELECT k AS method, last, n FROM event_totals WHERE name = 'login' AND user = ?1
) GROUP BY method`;
/** The person's (?1) last catch-up e-mail (src/digest.ts), with what the cron folded; 0 = never. */
export const DIGEST_LAST_SQL = `SELECT max(coalesce((SELECT max(ts) FROM events WHERE name = 'digest_mail' AND user = ?1), 0),
  coalesce((SELECT last FROM event_totals WHERE name = 'digest_mail' AND user = ?1 AND k = ''), 0)) AS ts`;
