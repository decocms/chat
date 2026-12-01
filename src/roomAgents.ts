// Room agents (msg 7268; owner, Dec 2026: one entity = one agent). One row = one agent of a person in a room: its @name
// there (unique per person and room), its kind, role and runner group (persona_id), its switch (on_) and its opening
// stages (switched_at, runner_at, started_at). agent_id points at the agent (`agents`, id `a_…`, one per row): where it
// runs and its current session live there (src/agentEntity.ts).
//
// This table is the only source of truth for a person's agents in a room. Delivery (src/delivery.ts seatOn), the names
// (src/agentNames.ts selfIn), the router's address (seatsOf) and every view of the app (GET /api/books/:id/agents) read
// it, and every switch of the app writes on_ here (src/seatSwitch.ts).
//
// Columns from before the agent entity (session_id, prev_agent_id, epoch, lease_at, bound_at, seat_nonce) and the
// tables before room_agents (agent_rooms, machine_rooms, persona_rooms) are not read or written any more; the one-time
// migrations that moved them (agents_default_off, room_agents_backfill, room_agents_switches,
// room_agents_one_per_persona, agents_entity) ran in production and were removed (Dec 2026).
//
// The runner gives each Claude it opens the agent's token (DECO_CHAT_AGENT=<agent id>:<nonce>; an older runner gives
// DECO_CHAT_SEAT=<row id>:<nonce>, still accepted). /clear keeps the process and its env, so the new session binds the
// same agent (same name, epoch + 1). The runner asks the server for the agent's last session (claude_rooms,
// runnerSeats) and reopens it with --resume.

import { AGENT_ID, AGENTS_CONN_INDEX, createRoomAgent, newNonce } from "./agentEntity";
import { MACHINE_FRESH } from "./delivery";
import type { AddrSeat } from "./router-rule";

/** The table in its shape after the agent entity (owner, Dec 2026). agent_id is the agent (`agents`, a real foreign key,
 *  one row per agent). On a database made before, ROOM_AGENTS_REBUILD (the cleanup PR) gives the old table this shape. */
export const ROOM_AGENTS_TABLE = `(id TEXT PRIMARY KEY, email TEXT NOT NULL, book_id TEXT NOT NULL, machine_id TEXT, agent_id TEXT NOT NULL REFERENCES agents (id), name TEXT NOT NULL, kind TEXT, role TEXT, persona_id TEXT, on_ INTEGER NOT NULL DEFAULT 0, switched_at INTEGER, runner_at INTEGER, started_at INTEGER)`;
/** The columns of ROOM_AGENTS_TABLE, in order. */
export const ROOM_AGENTS_COLUMNS = "id, email, book_id, machine_id, agent_id, name, kind, role, persona_id, on_, switched_at, runner_at, started_at";
/** Its indexes: the @name is unique per person and room; one row per agent; one row per runner agent (persona) and room. */
export const ROOM_AGENTS_INDEXES = [
  `CREATE UNIQUE INDEX IF NOT EXISTS room_agents_name ON room_agents (email, book_id, name)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS room_agents_agent_one ON room_agents (agent_id)`,
  `CREATE INDEX IF NOT EXISTS room_agents_book ON room_agents (book_id)`,
  `CREATE INDEX IF NOT EXISTS room_agents_machine ON room_agents (machine_id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS room_agents_persona ON room_agents (book_id, persona_id) WHERE persona_id IS NOT NULL`,
];
export const ROOM_AGENTS_SCHEMA = [`CREATE TABLE IF NOT EXISTS room_agents ${ROOM_AGENTS_TABLE}`, ...ROOM_AGENTS_INDEXES];

/** Cleanup step 2 (owner, Dec 1 2026: "ok, vamos drop"), once (schema_v k = ROOM_AGENTS_REBUILD_KEY): room_agents in
 *  its final shape (SQLite adds a foreign key only by rebuilding the table): copy every row, drop the old table, rename,
 *  make the indexes. Then drop the tables from before room_agents. A plain INSERT: a row with no agent, or an agent that
 *  does not exist, fails the whole batch (one D1 transaction) and nothing changes. Run again (two isolates at once), it
 *  copies the new table into a new one: the same rows. */
export const ROOM_AGENTS_REBUILD_KEY = "room_agents_rebuild";
export const ROOM_AGENTS_REBUILD = [
  `CREATE TABLE IF NOT EXISTS room_agents_v2 ${ROOM_AGENTS_TABLE}`,
  `INSERT INTO room_agents_v2 (${ROOM_AGENTS_COLUMNS}) SELECT ${ROOM_AGENTS_COLUMNS} FROM room_agents`,
  `DROP TABLE room_agents`,
  `ALTER TABLE room_agents_v2 RENAME TO room_agents`,
  ...ROOM_AGENTS_INDEXES,
  `DROP TABLE IF EXISTS agent_rooms`,
  `DROP TABLE IF EXISTS machine_rooms`,
  `DROP TABLE IF EXISTS persona_rooms`,
];

/** Made once, after the ALTERs that add agents.conn_id (src/index.ts ONCE). */
export const AGENTS_CONN_INDEX_KEY = "agents_conn_index";
export { AGENTS_CONN_INDEX };

// ---- the session headers ----

/** The raw session id that the CLI sends (x-deco-chat-session): Claude Code's CLAUDE_CODE_SESSION_ID or Codex's
 *  CODEX_THREAD_ID. Kept only when it is the session of this agent (agent id = s_ + sha256 of "<client>:<session>",
 *  cli/deco-chat.ts agentId), so a caller cannot take another session's seat with its id. */
export const SESSION_HEADER = "x-deco-chat-session";
const SESSION_ID = /^[\w-]{8,80}$/;
const verified = new Map<string, string>();
export async function sessionOf(raw: string | null, agent: string): Promise<string | null> {
  if (!raw || !SESSION_ID.test(raw) || !/^s_[a-f0-9]{32}$/.test(agent)) return null;
  if (verified.get(agent) === raw) return raw;
  for (const client of ["claude-code", "codex"]) {
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${client}:${raw}`)));
    const hex = [...hash].map((b) => b.toString(16).padStart(2, "0")).join("");
    if (`s_${hex.slice(0, 32)}` === agent) {
      if (verified.size > 20_000) verified.clear();
      verified.set(agent, raw);
      return raw;
    }
  }
  return null;
}

/** The agent that a runner gives the Claude it opens: DECO_CHAT_AGENT=<agent id>:<nonce>, sent as x-deco-chat-agent. An
 *  older runner gives DECO_CHAT_SEAT=<room row id>:<nonce> (x-deco-chat-seat): the same agent. */
export const AGENT_HEADER = "x-deco-chat-agent";
export const SEAT_HEADER = "x-deco-chat-seat";
/** The folder of a session opened by hand, as 32 hex of a hash (the CLI never sends the path): its agent's key. */
export const FOLDER_HEADER = "x-deco-chat-folder";
export type Seat = { id: string; nonce: string };
export function seatOf(raw: string | null | undefined): Seat | null {
  const m = raw?.match(/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|a_[a-f0-9]{32}):([a-f0-9]{32})$/);
  return m ? { id: m[1], nonce: m[2] } : null;
}
export const folderOf = (raw: string | null | undefined) => (raw && /^[a-f0-9]{32}$/.test(raw) ? raw : null);

/** The agents of a runner's group (claude_rooms): for each room, the agent of that group there, made when the room is
 *  on and it has none (its name, else the first free one), with a token. The runner opens its process with
 *  DECO_CHAT_AGENT=<agent>:<nonce> (an older one: DECO_CHAT_SEAT=<row id>:<nonce>) and resumes `session`, the agent's
 *  last session. */
export async function runnerSeats(
  db: D1Database,
  email: string,
  machine: string,
  persona: { id: string; name: string; kind: string },
  rooms: { id: string; on: boolean }[],
): Promise<Map<string, { seat: string; agent: string; session: string | null; name: string }>> {
  const read = async () =>
    (
      await db
        .prepare(
          `SELECT ra.id, ra.book_id, e.id AS agent, e.nonce, e.claude_session_id AS session, ra.name FROM room_agents ra JOIN agents e ON e.id = ra.agent_id
           WHERE ra.email = ? AND ra.persona_id = ? ORDER BY e.started_at DESC`,
        )
        .bind(email, persona.id)
        .all<{ id: string; book_id: string; agent: string; nonce: string | null; session: string | null; name: string }>()
    ).results;
  let rows = await read();
  const missing = rooms.filter((r) => r.on && !rows.some((x) => x.book_id === r.id)).slice(0, 50);
  for (const r of missing)
    await createRoomAgent(db, {
      email,
      book: r.id,
      name: persona.name,
      kind: persona.kind,
      machine,
      persona: persona.id,
      on: true,
      nonce: true,
      existing: async () => db.prepare(`SELECT 1 AS x FROM room_agents WHERE book_id = ? AND persona_id = ?`).bind(r.id, persona.id).first() as never,
    }).catch((e) => console.error("room_agents runner agent", String(e)));
  const noNonce = (await read()).filter((r) => !r.nonce && AGENT_ID.test(r.agent));
  if (noNonce.length) await db.batch(noNonce.map((r) => db.prepare(`UPDATE agents SET nonce = ? WHERE id = ? AND nonce IS NULL`).bind(newNonce(), r.agent)));
  rows = await read();
  const out = new Map<string, { seat: string; agent: string; session: string | null; name: string }>();
  for (const r of rows)
    if (r.nonce && !out.has(r.book_id)) out.set(r.book_id, { seat: `${r.id}:${r.nonce}`, agent: `${r.agent}:${r.nonce}`, session: r.session, name: r.name });
  return out;
}

// ---- PR 3: delivery by address ----

/** A seat is online when its session called within this time, as a listener counts as listening (src/person.ts
 *  LISTEN_FRESH; that file needs the Workers runtime, so the number is here too). Presence only: it decides no name. */
export const SEAT_ONLINE = 12 * 60_000;

/** The person's seats in the room, for the address of a message (src/router-rule.ts address): its switch (on_),
 *  whether its session is online here (it called within SEAT_ONLINE and does not listen only to another room), and
 *  whether it comes back by itself when it is offline (resumes: an agent whose computer's runner checked in within
 *  MACHINE_FRESH reopens its session, src/agent.ts claude_rooms). A sandbox's row is not a seat here: it is a handle
 *  (src/book.ts ownHandles). */
export async function seatsOf(db: D1Database, email: string, book: string, now = Date.now()): Promise<(AddrSeat & { agent: string | null })[]> {
  // agent: the connection that runs the seat's agent now (the router compares it with the caller). online: that
  // session is live and called within SEAT_ONLINE, not only to another room.
  const rows = (
    await db
      .prepare(
        `SELECT ra.id, ra.name, ra.role, ra.kind, e.conn_id AS agent, ra.on_,
           (ag.id IS NOT NULL AND e.state = 'live' AND max(coalesce(ag.seen_at, 0), coalesce(ag.listening_at, 0)) > ?3 AND (ag.listen_room IS NULL OR ag.listen_room = ?2)) AS online,
           (ra.persona_id IS NOT NULL AND coalesce(mc.seen_at, 0) > ?4) AS resumes
         FROM room_agents ra LEFT JOIN agents e ON e.id = ra.agent_id LEFT JOIN agents ag ON ag.id = e.conn_id LEFT JOIN machines mc ON mc.id = coalesce(e.machine_id, ra.machine_id)
         WHERE ra.email = ?1 AND ra.book_id = ?2 AND coalesce(ra.kind, '') != 'sandbox' ORDER BY ra.name`,
      )
      .bind(email, book, now - SEAT_ONLINE, now - MACHINE_FRESH)
      .all<{ id: string; name: string; role: string | null; kind: string | null; agent: string | null; on_: number; online: number; resumes: number }>()
  ).results;
  return rows.map((r) => ({ id: r.id, name: r.name, role: r.role, kind: r.kind, agent: r.agent, on: !!r.on_, online: !!r.online, resumes: !!r.resumes }));
}
