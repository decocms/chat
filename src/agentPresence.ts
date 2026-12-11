// Down detection for agents (owner decision 4, Dec 2026). No heartbeat API: each machine's CLI hub keeps one hibernating
// WebSocket on its person's channel (src/person.ts), tagged with its machine, and sends "ping" every HUB_PING (answered
// by the auto-response, without waking the object). The agents of a machine are down when:
//   - its socket closed (webSocketClose: markMachineDown), or
//   - the socket is open but its last auto-response is older than DOWN_AFTER (machineDown, read by the app's list).
// The hub also says which sessions live on the machine (its listeners, while their Claude process lives) when that set
// changes and each time its socket opens: {t:"sessions", ids} (applyLiveSessions). The list is not proof that a missing
// session ended: a hub that just (re)connected can send a list without sessions that live (Dec 2026: after a deploy,
// one person's agents of one machine dropped in the same second, up to 17 at once). So a live agent that is not in the
// list ends only when its session did not call for REPORT_GRACE. A hub of CLI 1.10.125 or newer also says which
// sessions it saw exit (it tracked the pid of their Claude and that pid is gone): {t:"exited", ids}
// (applyExitedSessions). Those end at once. An older server ignores that message.
// A session that calls again is live again (src/agentEntity.ts refresh).
// Each time one of these ends or downs agents, it writes an `agent_session_end` event (src/track.ts): which agents, the
// cause (sessions: the hub's list left them out and they were quiet; exit: the hub saw their Claude exit; socket: the
// hub's socket closed) and, for a list, how many sessions it had and how many missing agents it kept because they
// called recently (kept). Many agents of one machine in one event is a machine-wide cause, not one Claude that exited.

import { SESSION_FRESH } from "./agentEntity";
import { track } from "./track";

/** The hub's ping (cli/deco-chat.ts hub). */
export const HUB_PING = 45_000;
/** Three pings missed: down. */
export const DOWN_AFTER = 3 * HUB_PING;
/** A live agent that the hub's list leaves out stays live when its session called within this time. It is the time in
 *  which a session counts as listening or working (SESSION_FRESH, 12 min): a Claude that waits in `listen` checks in
 *  only about every 10 min through the hub (src/person.ts LISTEN_FRESH), so a window of a few minutes would still end
 *  most of the idle listeners that a short list leaves out. A session that is quiet for longer is not shown as
 *  listening by the app, so the list can end it. */
export const REPORT_GRACE = SESSION_FRESH;

/** One hub socket of a machine, as the Person DO sees it. */
export type HubSocket = { machine: string; pongAt: number | null; openedAt: number | null };

/** Down: no socket of the machine answered a ping within DOWN_AFTER (a socket that is newer than that is not down yet). */
export function machineDown(sockets: HubSocket[], machine: string, now: number): boolean {
  const mine = sockets.filter((s) => s.machine === machine);
  if (!mine.length) return false; // no socket known here (an older CLI hub, or it closed: markMachineDown wrote it)
  return mine.every((s) => now - Math.max(s.pongAt ?? 0, s.openedAt ?? 0) > DOWN_AFTER);
}

/** Since when the machine is down (its last answer to a ping, or when its socket opened), or null when it is not. */
export function machineDownSince(sockets: HubSocket[], machine: string, now: number): number | null {
  if (!machineDown(sockets, machine, now)) return null;
  return Math.max(0, ...sockets.filter((s) => s.machine === machine).map((s) => Math.max(s.pongAt ?? 0, s.openedAt ?? 0))) || now;
}

/** The part of D1 used here (also type-checked without the Workers types, for the tests). */
type Stmt = { bind(...values: unknown[]): Stmt; run(): Promise<{ meta: { changes: number } }>; all<T = unknown>(): Promise<{ results: T[] }> };
type Db = { prepare(sql: string): Stmt };

const AGENT_ROW = `id LIKE 'a!_%' ESCAPE '!'`;

/** The `agent_session_end` event of the agents that one report ended or downed (none, and none kept: no event). */
async function trackEnded(db: Db, email: string, machine: string, ended: { id: string }[], dims: { cause: "sessions" | "socket" | "exit"; reported?: number; kept?: number }) {
  if (!ended.length && !dims.kept) return;
  await track({ DB: db }, "agent_session_end", {
    user: email,
    dims: { machine, ...dims, n: ended.length, agents: ended.map((r) => r.id).join(",") },
  });
}

/** The machine's hub socket closed: its live agents are down. */
export async function markMachineDown(db: Db, email: string, machine: string, now = Date.now()): Promise<number> {
  const down = (
    await db
      .prepare(`UPDATE agents SET state = 'down', ended_at = ?1, end_reason = 'socket' WHERE email = ?2 AND machine_id = ?3 AND state = 'live' AND ${AGENT_ROW} RETURNING id`)
      .bind(now, email, machine)
      .all<{ id: string }>()
  ).results;
  await trackEnded(db, email, machine, down, { cause: "socket" });
  return down.length;
}

/** Session (connection) ids the hub may report. */
const CONN = /^s_[a-f0-9]{32}$/;

/** The session ids of a hub message: valid ids only, at most 100. */
const connIds = (raw: unknown) => (Array.isArray(raw) ? raw : []).filter((x): x is string => typeof x === "string" && CONN.test(x)).slice(0, 100);

/** SQL: agent row `e` was bound, or its session (connection row) called or listened, after `since`. */
const calledSince = (e: string, since: string) =>
  `(coalesce(${e}.started_at, 0) > ${since}
    OR EXISTS (SELECT 1 FROM agents lc WHERE lc.id = ${e}.conn_id AND max(coalesce(lc.seen_at, 0), coalesce(lc.listening_at, 0)) > ${since})
    OR EXISTS (SELECT 1 FROM agent_listeners al WHERE al.agent = ${e}.conn_id AND al.listening_at > ${since}))`;

/** The hub's list of the sessions that live on the machine now: a live agent of the machine whose session is not in it
 *  and did not call within REPORT_GRACE ended; a down agent whose session is in it (the socket came back) is live again. */
export async function applyLiveSessions(db: Db, email: string, machine: string, raw: unknown, now = Date.now()): Promise<number> {
  const ids = connIds(raw);
  const list = ids.length ? ids.map((_, i) => `?${i + 5}`).join(",") : "''";
  const missing = `email = ?2 AND machine_id = ?3 AND state = 'live' AND ${AGENT_ROW} AND (conn_id IS NULL OR conn_id NOT IN (${list}))`;
  const ended = (
    await db
      .prepare(
        `UPDATE agents SET state = 'ended', ended_at = ?1, end_reason = 'exited'
         WHERE ${missing} AND NOT ${calledSince("agents", "?4")} RETURNING id`,
      )
      .bind(now, email, machine, now - REPORT_GRACE, ...ids)
      .all<{ id: string }>()
  ).results;
  // The missing agents that stay live because they called recently (only counted, for the event).
  const kept =
    (
      await db
        .prepare(`SELECT count(*) AS n FROM agents WHERE ${missing} AND ${calledSince("agents", "?4")} AND ?1 IS NOT NULL`)
        .bind(now, email, machine, now - REPORT_GRACE, ...ids)
        .all<{ n: number }>()
    ).results[0]?.n ?? 0;
  const back = ids.length
    ? await db
        .prepare(
          `UPDATE agents SET state = 'live', ended_at = NULL, end_reason = NULL
           WHERE email = ?2 AND machine_id = ?3 AND state = 'down' AND ${AGENT_ROW} AND conn_id IN (${list}) AND ?1 IS NOT NULL AND ?4 IS NOT NULL`,
        )
        .bind(now, email, machine, now - REPORT_GRACE, ...ids)
        .run()
    : { meta: { changes: 0 } };
  await trackEnded(db, email, machine, ended, { cause: "sessions", reported: ids.length, kept });
  return ended.length + back.meta.changes;
}

/** The sessions whose Claude the hub saw exit (it tracked their pid, and the pid is gone): their live or down agents of
 *  the machine end at once, however recently they called. */
export async function applyExitedSessions(db: Db, email: string, machine: string, raw: unknown, now = Date.now()): Promise<number> {
  const ids = connIds(raw);
  if (!ids.length) return 0;
  const ended = (
    await db
      .prepare(
        `UPDATE agents SET state = 'ended', ended_at = ?1, end_reason = 'process_exit'
         WHERE email = ?2 AND machine_id = ?3 AND state IN ('live', 'down') AND ${AGENT_ROW} AND conn_id IN (${ids.map((_, i) => `?${i + 4}`).join(",")}) RETURNING id`,
      )
      .bind(now, email, machine, ...ids)
      .all<{ id: string }>()
  ).results;
  await trackEnded(db, email, machine, ended, { cause: "exit" });
  return ended.length;
}

/** Drop heartbeats for rooms the hub stopped listening to. A newer heartbeat wins a late stop. Each (agent, room) that
 *  stopped, once. */
export async function expireRoomListeners(db: Db, email: string, machine: string, raw: unknown[], now = Date.now()): Promise<{ book: string; agent: string }[]> {
  const rooms = new Map<string, { book: string; agent: string }>();
  for (const item of raw.slice(0, 20)) {
    const { agent, book, at } = item && typeof item === "object" ? item as { agent?: unknown; book?: unknown; at?: unknown } : {};
    if (typeof agent !== "string" || !CONN.test(agent) || typeof book !== "string" || !/^[a-z0-9]{6,40}$/.test(book)
      || typeof at !== "number" || !Number.isSafeInteger(at) || at <= 0) continue;
    const cutoff = Math.min(at, now);
    const expired = await db.prepare(`DELETE FROM agent_listeners WHERE agent = ?1 AND book_id = ?2 AND listening_at <= ?3
      AND EXISTS (SELECT 1 FROM agents WHERE id = ?1 AND email = ?4 AND machine_id = ?5)`)
      .bind(agent, book, cutoff, email, machine).run();
    const legacy = await db.prepare(`UPDATE agents SET listen_room = NULL, listening_at = NULL WHERE id = ?1 AND listen_room = ?2 AND listening_at <= ?3 AND email = ?4 AND machine_id = ?5`)
      .bind(agent, book, cutoff, email, machine).run();
    if (expired.meta.changes || legacy.meta.changes) rooms.set(`${agent} ${book}`, { book, agent });
  }
  return [...rooms.values()];
}
