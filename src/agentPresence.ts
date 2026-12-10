// Down detection for agents (owner decision 4, Dec 2026). No heartbeat API: each machine's CLI hub keeps one hibernating
// WebSocket on its person's channel (src/person.ts), tagged with its machine, and sends "ping" every HUB_PING (answered
// by the auto-response, without waking the object). The agents of a machine are down when:
//   - its socket closed (webSocketClose: markMachineDown), or
//   - the socket is open but its last auto-response is older than DOWN_AFTER (machineDown, read by the app's list).
// The hub also says which sessions live on the machine (its listeners, while their Claude process lives) when that set
// changes: {t:"sessions", ids} (applyLiveSessions). An agent whose session is not in the set ended (one Claude exited).
// A session that calls again is live again (src/agentEntity.ts refresh).
// Each time one of these ends or downs agents, it writes an `agent_session_end` event (src/track.ts): which agents, the
// cause (sessions: the hub's list left them out; socket: the hub's socket closed) and, for a list, how many sessions it
// had. Many agents of one machine in one event is a machine-wide cause, not one Claude that exited.

import { track } from "./track";

/** The hub's ping (cli/deco-chat.ts hub). */
export const HUB_PING = 45_000;
/** Three pings missed: down. */
export const DOWN_AFTER = 3 * HUB_PING;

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

/** The `agent_session_end` event of the agents that one report ended or downed (none: no event). */
async function trackEnded(db: Db, email: string, machine: string, ended: { id: string }[], dims: { cause: "sessions" | "socket"; reported?: number }) {
  if (!ended.length) return;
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

/** The hub's list of the sessions that live on the machine now: a live agent of the machine whose session is not in it
 *  ended; a down agent whose session is in it (the socket came back) is live again. */
export async function applyLiveSessions(db: Db, email: string, machine: string, raw: unknown, now = Date.now()): Promise<number> {
  const ids = (Array.isArray(raw) ? raw : []).filter((x): x is string => typeof x === "string" && CONN.test(x)).slice(0, 100);
  const list = ids.length ? ids.map((_, i) => `?${i + 4}`).join(",") : "''";
  const ended = (
    await db
      .prepare(
        `UPDATE agents SET state = 'ended', ended_at = ?1, end_reason = 'exited'
         WHERE email = ?2 AND machine_id = ?3 AND state = 'live' AND ${AGENT_ROW} AND (conn_id IS NULL OR conn_id NOT IN (${list})) RETURNING id`,
      )
      .bind(now, email, machine, ...ids)
      .all<{ id: string }>()
  ).results;
  const back = ids.length
    ? await db
        .prepare(
          `UPDATE agents SET state = 'live', ended_at = NULL, end_reason = NULL
           WHERE email = ?2 AND machine_id = ?3 AND state = 'down' AND ${AGENT_ROW} AND conn_id IN (${list}) AND ?1 IS NOT NULL`,
        )
        .bind(now, email, machine, ...ids)
        .run()
    : { meta: { changes: 0 } };
  await trackEnded(db, email, machine, ended, { cause: "sessions", reported: ids.length });
  return ended.length + back.meta.changes;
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
