// The external people one by one (Cecilia, 2026-12-16): deco brings people from outside deco into deco.chat, and the
// report rooms follow each of them. Only for the report rooms (METRICS_ROOMS, GET /api/metrics/external-people and the
// room app tool deco_chat_external_people). The growth numbers stay counts only (src/reports.ts growthMetrics).
// The message, active-day and agent-action numbers read D1 `events`, which keeps EVENTS_KEEP_DAYS days
// (src/eventRetention.ts); last seen and "connected an agent" also read what the retention folded (event_totals).
import type { ExternalPeople, ExternalPerson } from "../shared/schemas";
import { EVENTS_KEEP_DAYS } from "./eventRetention";
import { sharedReport } from "./aiSpendStore";
import { readD1 } from "./d1Read";
import { joinRead, personFilter } from "./reports";

const DAY = 86_400_000;
const BRT = 3 * 3600_000; // São Paulo, no DST since 2019
/** The most people in one answer, newest accounts first. */
export const EXTERNAL_PEOPLE_LIMIT = 500;

type Db = Pick<D1Database, "prepare">;

const STEPS = ["joined", "room", "message", "agent", "agent_acted"] as const;
const iso = (ms: number | null | undefined) => (ms ? new Date(ms).toISOString() : null);

/** Each external person (shared/internalPeople.ts) with an account. One read after the other, each one again if D1 is
 *  busy (readD1): all at once, they add to the load that makes D1 answer "overloaded". */
export async function externalPeople(env: { DB: Db }, now = Date.now()): Promise<ExternalPeople> {
  const from = now - EVENTS_KEEP_DAYS * DAY;
  const day = `CAST((ts - ${BRT}) / ${DAY} AS INTEGER)`;
  // dims is parsed only when valid: one bad row must not fail the whole read (see src/reports.ts issuesLine).
  const dim = (key: string) => `CASE WHEN json_valid(dims) THEN json_extract(dims, '$.${key}') END`;
  const users = await readD1(() =>
    env.DB.prepare(
      `SELECT email, name, created_at FROM users WHERE ${personFilter("email", { segment: "external" })} ORDER BY created_at DESC LIMIT ?`,
    )
      .bind(EXTERNAL_PEOPLE_LIMIT)
      .all<{ email: string; name: string | null; created_at: number | null }>(),
  );
  // The other reads look up only these people (one JSON parameter), by the index on the person: the events of everyone
  // else, most of the 91 days, are not read.
  const emails = JSON.stringify(users.results.map((u) => u.email));
  const who = (column: string) => `${column} IN (SELECT value FROM json_each(?1))`;
  const events = await readD1(() =>
    env.DB.prepare(
      `SELECT user,
         sum(name = 'message' AND coalesce(${dim("agent")}, 0) = 0) AS human,
         sum(name = 'message' AND ${dim("agent")} = 1) AS agent,
         sum(name = 'agent_call' AND coalesce(${dim("tool")}, '') != 'inbox') AS calls,
         max(name = 'agent_connected') AS connected,
         max(name = 'book_created') AS created,
         max(CASE WHEN name != 'login_code_sent' THEN ts END) AS last,
         count(DISTINCT CASE WHEN name != 'login_code_sent' AND ts >= ?3 THEN ${day} END) AS d7,
         count(DISTINCT CASE WHEN name != 'login_code_sent' AND ts >= ?4 THEN ${day} END) AS d14
       FROM events WHERE ${who("user")} AND ts >= ?2 GROUP BY user`,
    )
      .bind(emails, from, now - 7 * DAY, now - 14 * DAY)
      .all<{ user: string; human: number; agent: number; calls: number; connected: number; created: number; last: number | null; d7: number; d14: number }>(),
  );
  const folded = await readD1(() =>
    env.DB.prepare(`SELECT user, name, last FROM event_totals WHERE name IN ('*', 'agent_connected') AND k = '' AND ${who("user")}`)
      .bind(emails)
      .all<{ user: string; name: string; last: number | null }>(),
  );
  // Not the DMs, the smart Inbox (si…) or the chat channel (ch…): each person gets those without doing anything.
  const rooms = await readD1(() =>
    env.DB.prepare(
      `SELECT m.email, count(*) AS n FROM members m JOIN books b ON b.id = m.book_id
       WHERE b.dm IS NULL AND b.id NOT GLOB 'si*' AND b.id NOT GLOB 'ch*' AND ${who("m.email")} GROUP BY m.email`,
    )
      .bind(emails)
      .all<{ email: string; n: number }>(),
  );
  // The client of each person's most recently seen agent (SQLite takes the bare column from the max row).
  const agents = await readD1(() =>
    env.DB.prepare(`SELECT email, client, max(coalesce(seen_at, created_at, 0)) AS seen FROM agents WHERE ${who("email")} GROUP BY email`)
      .bind(emails)
      .all<{ email: string; client: string | null; seen: number }>(),
  );
  const byUser = <T extends { user: string }>(rows: T[]) => new Map(rows.map((r) => [r.user, r]));
  const ev = byUser(events.results);
  const lastSeen = byUser(folded.results.filter((r) => r.name === "*"));
  const everConnected = new Set(folded.results.filter((r) => r.name === "agent_connected").map((r) => r.user));
  const roomCount = new Map(rooms.results.map((r) => [r.email, r.n]));
  const agentOf = new Map(agents.results.map((r) => [r.email, r]));
  const people = users.results.map((u): ExternalPerson => {
    const e = ev.get(u.email);
    const n = roomCount.get(u.email) ?? 0;
    const agent = agentOf.get(u.email);
    const human = e?.human ?? 0,
      agentMsgs = e?.agent ?? 0;
    const reached = [
      true,
      n > 0 || !!e?.created,
      human > 0,
      !!agent || !!e?.connected || everConnected.has(u.email),
      agentMsgs > 0 || (e?.calls ?? 0) > 0,
    ];
    const last = Math.max(e?.last ?? 0, lastSeen.get(u.email)?.last ?? 0);
    return {
      email: u.email,
      name: u.name ?? null,
      signup_at: iso(u.created_at),
      step: STEPS[reached.lastIndexOf(true)] ?? "joined",
      last_seen: iso(last),
      active_days_7d: e?.d7 ?? 0,
      active_days_14d: e?.d14 ?? 0,
      human_messages: human,
      agent_messages: agentMsgs,
      rooms: n,
      agent_client: agent?.client || null,
    };
  });
  return {
    since: null,
    window_days: EVENTS_KEEP_DAYS,
    people,
    generated_at: new Date(now).toISOString(),
  };
}

const KEY = "external_people";
const inflight = new Map<string, Promise<ExternalPeople>>();

/**
 * The stored list (report_state, for 10 minutes, as sharedGrowth in src/reports.ts); since (ms): only the accounts made
 * from then on. The caller checks the room first.
 * It has names and e-mails, so there is one row for every `since`, replaced each time: the list is the newest accounts,
 * so the newest ones of a cohort are its first people. A row per date would keep a copy for each date asked.
 */
export async function sharedExternalPeople(
  env: { DB: D1Database },
  since: number | null = null,
  waitUntil?: (p: Promise<unknown>) => void,
): Promise<ExternalPeople> {
  const all = await joinRead(inflight, KEY, () => sharedReport(env.DB, KEY, () => externalPeople(env), () => 600_000, { waitUntil }), waitUntil);
  if (since == null) return all;
  return {
    ...all,
    since: new Date(since).toISOString().slice(0, 10),
    people: all.people.filter((p) => p.signup_at != null && Date.parse(p.signup_at) >= since),
  };
}

/** The cron: a stored list that nobody refreshed goes away, so the copy of the names and e-mails does not stay. */
export const expireExternalPeople = (env: { DB: Db }, now = Date.now()) =>
  env.DB.prepare(`UPDATE report_state SET v = NULL WHERE k = '${KEY}' AND until < ?`).bind(now).run();
