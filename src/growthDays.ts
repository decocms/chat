// The growth report's facts per São Paulo day (src/reports.ts growthMetrics), stored in report_state. A finished day
// does not change (events get ts = now when written), so its events are read one time, for every window, segment and
// since. Only the open day is read again, at most each 10 minutes.
// A day has no e-mail: a person is the start of a hash and the domain, which the external segment needs. The rows go
// when the report no longer needs them (expireGrowthDays), before the events themselves do (src/eventRetention.ts).
import { fitsD1, ROLLUP_GRACE, sharedReport } from "./aiSpendStore";
import { readD1 } from "./d1Read";

const DAY = 86_400_000;
const BRT = 3 * 3600_000; // São Paulo, no DST since 2019
/** The finished days that the report can need: 2 × 30 days, and the retention's 6 weeks. */
const DAYS = 60;
// The number is the version of DayFacts: change it when the shape or the query changes.
const DONE = "growth_day_1_";
const OPEN = "growth_open_1_";
/** The wait (ms) between two days when many are missing, so that the first fill is not one burst on D1. A test sets it
 *  to 0. */
export const FILL_WAIT = { ms: 200 };

type Db = Pick<D1Database, "prepare" | "batch">;
export const GROWTH_EVENTS = ["pageview", "login", "signup", "book_created", "agent_connected", "invite_sent", "message"] as const;

/** One São Paulo day (d, days since 1970). The numbers in active and rows are places in the lists; -1 is NULL. */
export type DayFacts = {
  d: number;
  users: string[];
  visitors: string[];
  texts: (string | number)[];
  /** user, first ts of the day (one per UTC day): any event but asking for a login code. */
  active: [number, number][];
  /** event (GROWTH_EVENTS), user, visitor, ref, utm, events, events of an agent. */
  rows: [number, number, number, number, number, number, number][];
};

export const dayOf = (ts: number) => Math.floor((ts - BRT) / DAY);

/** The person in the stored days: 16 digits of a hash, and "@domain" as in the e-mail. */
export async function personKey(email: string): Promise<string> {
  if (!email) return "";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email));
  const hash = [...new Uint8Array(digest)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
  const at = email.indexOf("@");
  return at < 0 ? hash : hash + email.slice(at);
}

const places = <T>() => {
  const list: T[] = [];
  const at = new Map<T, number>();
  const place = (x: T | null) => {
    if (x === null) return -1;
    let i = at.get(x);
    if (i === undefined) at.set(x, (i = list.push(x) - 1));
    return i;
  };
  return { list, place };
};

// dims is parsed only for the event that has the key, and only when valid: one bad row must not fail the whole read.
const dim = (name: string, key: string) => `CASE WHEN name = '${name}' AND json_valid(dims) THEN json_extract(dims, '$.${key}') END`;
/** One pass over a day's events. The `+` keeps SQLite on events_ts. */
export const DAY_SQL = `SELECT +user AS user, CASE WHEN name IN (${GROWTH_EVENTS.map((n) => `'${n}'`).join(", ")}) THEN name END AS name,
    CASE WHEN name IN ('pageview', 'login') THEN visitor END AS visitor, ${dim("pageview", "ref")} AS ref, ${dim("pageview", "utm")} AS utm,
    count(*) AS n, coalesce(sum(${dim("message", "agent")} = 1), 0) AS agent, min(CASE WHEN name != 'login_code_sent' THEN ts END) AS ts
  FROM events WHERE ts >= ? AND ts < ? GROUP BY 1, 2, 3, 4, 5, CAST(ts / ${DAY} AS INTEGER)`;

async function readDay(env: { DB: Db }, d: number): Promise<DayFacts> {
  const start = d * DAY + BRT;
  const { results } = await readD1(() =>
    env.DB.prepare(DAY_SQL)
      .bind(start, start + DAY)
      .all<{ user: string | null; name: string | null; visitor: string | null; ref: string | number | null; utm: string | number | null; n: number; agent: number; ts: number | null }>(),
  );
  const keys = new Map<string, string>();
  for (const { user } of results) if (user !== null && !keys.has(user)) keys.set(user, await personKey(user));
  const users = places<string>(), visitors = places<string>(), texts = places<string | number>();
  const first = new Map<string, [number, number]>();
  const rows = new Map<string, DayFacts["rows"][number]>();
  for (const r of results) {
    const user = users.place(r.user === null ? null : keys.get(r.user)!);
    if (r.user && r.ts !== null) {
      const utc = `${user}|${Math.floor(r.ts / DAY)}`;
      const seen = first.get(utc);
      if (!seen || r.ts < seen[1]) first.set(utc, [user, r.ts]);
    }
    if (r.name === null) continue;
    const row: DayFacts["rows"][number] = [GROWTH_EVENTS.indexOf(r.name as (typeof GROWTH_EVENTS)[number]), user, visitors.place(r.visitor), texts.place(r.ref), texts.place(r.utm), r.n, r.agent];
    // The two UTC days of a São Paulo day are one row here.
    const same = row.slice(0, 5).join("|");
    const had = rows.get(same);
    if (had) (had[5] += r.n), (had[6] += r.agent);
    else rows.set(same, row);
  }
  return { d, users: users.list, visitors: visitors.list, texts: texts.list, active: [...first.values()], rows: [...rows.values()] };
}

/** Stores the finished days in [from, end) that are missing, newest first. Each one is stored when it is read, so a fill
 *  that stops (D1 busy, the request ends) goes on from there the next time. Returns the days that are too large for one
 *  D1 value: they are read again each time, so that a busy day does not make every report fail. */
async function fill(env: { DB: Db }, from: number, end: number): Promise<DayFacts[]> {
  const { results } = await readD1(() => env.DB.prepare(`SELECT k FROM report_state WHERE k >= ? AND k < ?`).bind(DONE + from, DONE + end).all<{ k: string }>());
  const have = new Set(results.map((r) => r.k));
  const large: DayFacts[] = [];
  for (let d = end - 1; d >= from; d--) {
    if (have.has(DONE + d)) continue;
    const facts = await readDay(env, d);
    const text = JSON.stringify(facts);
    if (fitsD1(text)) await readD1(() => env.DB.prepare(`INSERT OR REPLACE INTO report_state (k, v) VALUES (?, ?)`).bind(DONE + d, text).run());
    else {
      console.error("Growth day too large to store", { d });
      large.push(facts);
    }
    if (FILL_WAIT.ms) await new Promise<void>((r) => setTimeout(r, FILL_WAIT.ms));
  }
  return large;
}

/** The facts of each day from `from` up to today. One isolate at a time reads events, whichever report asks. */
export async function growthDays(env: { DB: Db }, from: number, now = Date.now()): Promise<DayFacts[]> {
  const today = dayOf(now);
  // Yesterday stays open for a moment: an event can be written a little after its ts.
  const open = dayOf(now - ROLLUP_GRACE);
  const oldest = today - DAYS;
  const live = await sharedReport(
    env.DB,
    `${OPEN}${today}_${open}`,
    async () => {
      await fill(env, oldest, open);
      const days: DayFacts[] = [];
      for (let d = open; d <= today; d++) days.push(await readDay(env, d));
      return days;
    },
    () => 600_000,
  );
  const start = Math.max(from, oldest);
  const stored = () => readD1(() => env.DB.prepare(`SELECT v FROM report_state WHERE k >= ? AND k < ? ORDER BY k`).bind(DONE + start, DONE + open).all<{ v: string }>());
  let done = await stored();
  let large: DayFacts[] = [];
  if (done.results.length < open - start) {
    large = await fill(env, start, open);
    done = await stored();
  }
  return [...done.results.map((r) => JSON.parse(r.v) as DayFacts), ...large, ...live];
}

/** The cron: the days that no report needs, and every row of another version. */
export const expireGrowthDays = (env: { DB: Db }, now = Date.now()) =>
  env.DB.prepare(
    `DELETE FROM report_state WHERE (k GLOB 'growth_day_*' AND (k NOT GLOB '${DONE}*' OR k < ?1))
       OR (k GLOB 'growth_open_*' AND (k NOT GLOB '${OPEN}*' OR k < ?2))`,
  )
    .bind(DONE + (dayOf(now) - DAYS), OPEN + dayOf(now))
    .run();
