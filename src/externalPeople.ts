// The external people one by one (Cecilia, 2026-12-16): deco brings people from outside deco into deco.chat, and the
// report rooms follow each of them. Only for the report rooms (METRICS_ROOMS, GET /api/metrics/external-people and the
// room app tool deco_chat_external_people). The growth numbers stay counts only (src/reports.ts growthMetrics).
// The message, active-day and agent-action numbers read D1 `events`, which keeps EVENTS_KEEP_DAYS days
// (src/eventRetention.ts); last seen and "connected an agent" also read what the retention folded (event_totals).
import type { ExternalPeople, ExternalPerson } from "../shared/schemas";
import { EVENTS_KEEP_DAYS } from "./eventRetention";
import { checked, sameLast } from "./productData";
import { personFilter } from "./reports";

const DAY = 86_400_000;
const BRT = 3 * 3600_000; // São Paulo, no DST since 2019
/** The most people in one answer, newest accounts first. */
export const EXTERNAL_PEOPLE_LIMIT = 500;

type Db = Pick<D1Database, "prepare">;

const STEPS = ["joined", "room", "message", "agent", "agent_acted"] as const;
const iso = (ms: number | null | undefined) => (ms ? new Date(ms).toISOString() : null);

/** Each external person (shared/internalPeople.ts) with an account; since (ms): only accounts made from then on. */
export async function externalPeople(env: { DB: Db }, since: number | null = null, now = Date.now()): Promise<ExternalPeople> {
  const who = (column: string) => personFilter(column, { segment: "external", since });
  const from = now - EVENTS_KEEP_DAYS * DAY;
  const day = `CAST((ts - ${BRT}) / ${DAY} AS INTEGER)`;
  // dims is parsed only when valid: one bad row must not fail the whole read (see src/reports.ts issuesLine).
  const dim = (key: string) => `CASE WHEN json_valid(dims) THEN json_extract(dims, '$.${key}') END`;
  const [users, events, folded, kept, rooms, agents] = await Promise.all([
    env.DB.prepare(`SELECT email, name, created_at FROM users WHERE ${who("email")} ORDER BY created_at DESC LIMIT ?`)
      .bind(EXTERNAL_PEOPLE_LIMIT)
      .all<{ email: string; name: string | null; created_at: number | null }>(),
    env.DB.prepare(
      `SELECT user,
         sum(name = 'message' AND coalesce(${dim("agent")}, 0) = 0) AS human,
         sum(name = 'message' AND ${dim("agent")} = 1) AS agent,
         sum(name = 'agent_call' AND coalesce(${dim("tool")}, '') != 'inbox') AS calls,
         max(name = 'agent_connected') AS connected,
         max(name = 'book_created') AS created,
         max(CASE WHEN name != 'login_code_sent' THEN ts END) AS last,
         count(DISTINCT CASE WHEN name != 'login_code_sent' AND ts >= ?2 THEN ${day} END) AS d7,
         count(DISTINCT CASE WHEN name != 'login_code_sent' AND ts >= ?3 THEN ${day} END) AS d14
       FROM events WHERE ts >= ?1 AND ${who("user")} GROUP BY user`,
    )
      .bind(from, now - 7 * DAY, now - 14 * DAY)
      .all<{ user: string; human: number; agent: number; calls: number; connected: number; created: number; last: number | null; d7: number; d14: number }>(),
    env.DB.prepare(`SELECT user, name, last FROM event_totals WHERE name IN ('*', 'agent_connected') AND k = '' AND ${who("user")}`)
      .all<{ user: string; name: string; last: number | null }>(),
    env.DB.prepare(`SELECT email, what, ts FROM person_last WHERE what IN ('seen', 'agent_connected') AND ${who("email")}`)
      .all<{ email: string; what: string; ts: number }>(),
    // Not the DMs, the smart Inbox (si…) or the chat channel (ch…): each person gets those without doing anything.
    env.DB.prepare(
      `SELECT m.email, count(*) AS n FROM members m JOIN books b ON b.id = m.book_id
       WHERE b.dm IS NULL AND b.id NOT GLOB 'si*' AND b.id NOT GLOB 'ch*' AND ${who("m.email")} GROUP BY m.email`,
    ).all<{ email: string; n: number }>(),
    // The client of each person's most recently seen agent (SQLite takes the bare column from the max row).
    env.DB.prepare(`SELECT email, client, max(coalesce(seen_at, created_at, 0)) AS seen FROM agents WHERE ${who("email")} GROUP BY email`)
      .all<{ email: string; client: string | null; seen: number }>(),
  ]);
  const byUser = <T extends { user: string }>(rows: T[]) => new Map(rows.map((r) => [r.user, r]));
  const ev = byUser(events.results);
  const lastSeen = byUser(folded.results.filter((r) => r.name === "*"));
  const everConnected = new Set(folded.results.filter((r) => r.name === "agent_connected").map((r) => r.user));
  const roomCount = new Map(rooms.results.map((r) => [r.email, r.n]));
  const agentOf = new Map(agents.results.map((r) => [r.email, r]));
  const keptOf = (what: string) => new Map(kept.results.filter((r) => r.what === what).map((r) => [r.email, r.ts]));
  const keptSeen = keptOf("seen");
  const keptAgent = keptOf("agent_connected");
  const people = users.results.map((u): ExternalPerson => {
    const e = ev.get(u.email);
    const n = roomCount.get(u.email) ?? 0;
    const agent = agentOf.get(u.email);
    const human = e?.human ?? 0,
      agentMsgs = e?.agent ?? 0;
    const oldConnected = !!e?.connected || everConnected.has(u.email);
    const connected = checked("agent_connected", keptAgent.has(u.email), oldConnected, keptAgent.has(u.email) === oldConnected);
    const reached = [
      true,
      n > 0 || !!e?.created,
      human > 0,
      !!agent || connected,
      agentMsgs > 0 || (e?.calls ?? 0) > 0,
    ];
    const oldLast = Math.max(e?.last ?? 0, lastSeen.get(u.email)?.last ?? 0);
    const newLast = keptSeen.get(u.email) ?? 0;
    const last = checked("seen", newLast, oldLast, sameLast("seen", newLast, oldLast));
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
    since: since != null ? new Date(since).toISOString().slice(0, 10) : null,
    window_days: EVENTS_KEEP_DAYS,
    people,
    generated_at: new Date(now).toISOString(),
  };
}
