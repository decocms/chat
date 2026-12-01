// Room agents (msg 7268; owner, Dec 2026: one entity = one agent). One row = one agent of a person in a room: its @name
// there (unique per person and room), its kind, role and runner group (persona_id), its switch (on_) and its opening
// stages (switched_at, runner_at, started_at). agent_id points at the agent (`agents`, id `a_…`, one per row): where it
// runs and its current session live there (src/agentEntity.ts).
//
// This table is the only source of truth for a person's agents in a room. Delivery (src/delivery.ts seatOn), the names
// (src/agentNames.ts selfIn), the router's address (seatsOf) and every view of the app (GET /api/books/:id/agents) read
// it, and every switch of the app writes on_ here (src/seatSwitch.ts).
//
// Columns from before the agent entity (session_id, prev_agent_id, epoch, lease_at, bound_at, seat_nonce) are not read
// or written any more: AGENTS_ENTITY moved them to the agent's row.
//
// The runner gives each Claude it opens the agent's token (DECO_CHAT_AGENT=<agent id>:<nonce>; an older runner gives
// DECO_CHAT_SEAT=<row id>:<nonce>, still accepted). /clear keeps the process and its env, so the new session binds the
// same agent (same name, epoch + 1). The runner asks the server for the agent's last session (claude_rooms,
// runnerSeats) and reopens it with --resume.

import { AGENT_ID, AGENTS_CONN_INDEX, createRoomAgent, newNonce } from "./agentEntity";
import { LEGACY_DELIVERS, MACHINE_FRESH, legacyJoins } from "./delivery";
import type { AddrSeat } from "./router-rule";

export const ROOM_AGENTS_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS room_agents (id TEXT PRIMARY KEY, email TEXT NOT NULL, book_id TEXT NOT NULL, machine_id TEXT, session_id TEXT, agent_id TEXT, name TEXT NOT NULL, kind TEXT, role TEXT, persona_id TEXT, on_ INTEGER NOT NULL DEFAULT 0, epoch INTEGER NOT NULL DEFAULT 0, lease_at INTEGER, bound_at INTEGER, seat_nonce TEXT, prev_agent_id TEXT, switched_at INTEGER, runner_at INTEGER, started_at INTEGER)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS room_agents_session ON room_agents (book_id, session_id) WHERE session_id IS NOT NULL`,
  `CREATE UNIQUE INDEX IF NOT EXISTS room_agents_agent ON room_agents (book_id, agent_id) WHERE agent_id IS NOT NULL`,
  `CREATE UNIQUE INDEX IF NOT EXISTS room_agents_name ON room_agents (email, book_id, name)`,
  `CREATE INDEX IF NOT EXISTS room_agents_machine ON room_agents (machine_id)`,
];
/** One seat per agent (persona) in a room (product owner: (person, agent, room) → exactly one machine and session).
 *  Made by ROOM_AGENTS_ONE_PER_PERSONA, after it merges the rows that broke it, not in ROOM_AGENTS_SCHEMA: the index
 *  cannot be made while the duplicates are there. */
export const ROOM_AGENTS_PERSONA_INDEX = `CREATE UNIQUE INDEX IF NOT EXISTS room_agents_persona ON room_agents (book_id, persona_id) WHERE persona_id IS NOT NULL`;
/** Columns added after PR 1 (the table may exist without them). The opening stages of a seat (the app's "Enviando…",
 *  "Abrindo na <máquina>…", "Iniciando o Claude…", shared/agentStage.ts): switched_at = when its switch went on,
 *  runner_at = when its machine's runner got it (claude_rooms), started_at = when that runner opened or woke its process. */
export const ROOM_AGENTS_ALTERS = [
  `ALTER TABLE room_agents ADD COLUMN seat_nonce TEXT`,
  `ALTER TABLE room_agents ADD COLUMN prev_agent_id TEXT`,
  `ALTER TABLE room_agents ADD COLUMN switched_at INTEGER`,
  `ALTER TABLE room_agents ADD COLUMN runner_at INTEGER`,
  `ALTER TABLE room_agents ADD COLUMN started_at INTEGER`,
];

/** A UUID v4 in SQL (the backfill makes rows in bulk). */
const UUID_SQL = `lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))`;

/** The one-time backfill (schema_v k = ROOM_AGENTS_BACKFILL_KEY, src/index.ts). Each step skips a row that exists, so
 *  it can run again with no change:
 *  1. Each agent with a name in a room (agent_rooms.name) that called within NAME_KEEP, in a room of its person: its
 *     seat, with its machine, agent and kind, and its switch then (LEGACY_DELIVERS: persona_rooms, then agent_rooms.delivery,
 *     then machine_rooms; members.claude_on is already in those rows, see AGENTS_DEFAULT_OFF). Two
 *     agents with one name: an agent's process first, then the newest call keeps it; the other gets a seat at its next
 *     call.
 *  2. Each agent (agent_personas) with a switch in a room (persona_rooms) and no seat there yet: its seat with no
 *     process (agent_id NULL), and that switch.
 *  Binds: ?1 = the oldest call that keeps a name. */
export const ROOM_AGENTS_BACKFILL_KEY = "room_agents_backfill";
export const ROOM_AGENTS_BACKFILL = [
  `INSERT INTO room_agents (id, email, book_id, machine_id, session_id, agent_id, name, kind, role, persona_id, on_, epoch, lease_at, bound_at)
   SELECT ${UUID_SQL}, ag.email, ar.book_id, ag.machine_id, NULL, ag.id, ar.name,
     coalesce(p.kind, CASE WHEN ag.client LIKE '%codex%' THEN 'codex' ELSE 'claude' END), ag.role, p.id, ${LEGACY_DELIVERS}, 0,
     coalesce(ag.seen_at, ag.listening_at), coalesce(ag.seen_at, ag.listening_at)
   FROM agent_rooms ar JOIN agents ag ON ag.id = ar.agent JOIN members m ON m.email = ag.email AND m.book_id = ar.book_id
   ${legacyJoins("ar.book_id")}
   WHERE ar.name IS NOT NULL AND coalesce(ag.seen_at, ag.listening_at, 0) > ?1
   ORDER BY p.id IS NULL, coalesce(ag.seen_at, ag.listening_at, 0) DESC
   ON CONFLICT DO NOTHING`,
  `INSERT INTO room_agents (id, email, book_id, machine_id, session_id, agent_id, name, kind, role, persona_id, on_, epoch, lease_at, bound_at)
   SELECT ${UUID_SQL}, p.email, pr.book_id, p.machine_id, NULL, NULL, p.name, p.kind, NULL, p.id, coalesce(pr.on_, 0), 0, NULL, NULL
   FROM persona_rooms pr JOIN agent_personas p ON p.id = pr.persona_id JOIN members m ON m.email = p.email AND m.book_id = pr.book_id
   WHERE NOT EXISTS (SELECT 1 FROM room_agents x WHERE x.book_id = pr.book_id AND x.persona_id = p.id)
   ON CONFLICT DO NOTHING`,
];

/** The one-time move of the last switches that only the old tables held (schema_v k = ROOM_AGENTS_SWITCHES_KEY, msg 7268
 *  PR 5), after the backfill: a session with no seat in a room follows the seats there (src/delivery.ts seatOn), so
 *  each switch that is on and has no seat to follow gets a free seat (no process, on), as a switch turned on now makes
 *  (src/seatSwitch.ts):
 *  1. A computer of the person seen since ?1 (machines) that is on in a room (machine_rooms) where it has no seat.
 *  2. A session with no computer and no agent (Claude.ai, an older CLI) seen since ?1 that is on in a room
 *     (agent_rooms.delivery) where the person has no seat of its kind with no computer: one seat for that kind.
 *  The seat is named claude (codex for a codex session), else the first of -2 … -4 that is free; one statement per name,
 *  so a second statement skips what the first made. It never changes a seat and can run again with no change. */
export const ROOM_AGENTS_SWITCHES_KEY = "room_agents_switches";
const SEAT_NAMES = ["", "-2", "-3", "-4"];
export const ROOM_AGENTS_SWITCHES = {
  machines: SEAT_NAMES.map(
    (n) => `INSERT INTO room_agents (id, email, book_id, machine_id, name, kind, on_, epoch)
   SELECT ${UUID_SQL}, x.email, mr.book_id, x.id, 'claude${n}', 'claude', 1, 0
   FROM machine_rooms mr JOIN machines x ON x.id = mr.machine_id JOIN members m ON m.email = x.email AND m.book_id = mr.book_id
   WHERE mr.on_ = 1 AND x.seen_at > ?1 AND m.archived_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM room_agents ra WHERE ra.book_id = mr.book_id AND ra.machine_id = x.id)
     AND NOT EXISTS (SELECT 1 FROM room_agents ra WHERE ra.book_id = mr.book_id AND ra.email = x.email AND ra.name = 'claude${n}')
   ON CONFLICT DO NOTHING`,
  ),
  sessions: SEAT_NAMES.map(
    (n) => `INSERT INTO room_agents (id, email, book_id, machine_id, name, kind, on_, epoch)
   SELECT ${UUID_SQL}, email, book_id, NULL, kind || '${n}', kind, 1, 0 FROM (
     SELECT DISTINCT a.email, dr.book_id, CASE WHEN a.client LIKE '%codex%' THEN 'codex' ELSE 'claude' END AS kind
     FROM agent_rooms dr JOIN agents a ON a.id = dr.agent JOIN members m ON m.email = a.email AND m.book_id = dr.book_id
     WHERE dr.delivery = 1 AND a.machine_id IS NULL AND a.persona_id IS NULL AND a.seen_at > ?1 AND m.archived_at IS NULL) s
   WHERE NOT EXISTS (SELECT 1 FROM room_agents ra WHERE ra.book_id = s.book_id AND ra.email = s.email AND ra.machine_id IS NULL AND ra.persona_id IS NULL AND ra.kind = s.kind)
     AND NOT EXISTS (SELECT 1 FROM room_agents ra WHERE ra.book_id = s.book_id AND ra.email = s.email AND ra.name = s.kind || '${n}')
   ON CONFLICT DO NOTHING`,
  ),
};
/** The one-time merge of an agent's seats in a room (schema_v k = ROOM_AGENTS_ONE_PER_PERSONA_KEY). Before it, a second
 *  process of an agent that called in a room where the agent's seat was live got a new seat with the next free name
 *  and the same persona_id (claimSeat's last INSERT): bugmac-2 next to bugmac. Per (room, agent) it keeps the seat with
 *  the newest lease (then the one with the agent's name, then the newest bind), gives it the switch of the group (on
 *  when one was on), points the router's stored addresses (router_log.to_ids) at it, deletes the other seats and then
 *  makes the unique index. A process that held a deleted seat has no row: its next call gets the agent's name and no
 *  seat (claimSeat). Each step finds nothing to do on clean data, so it can run again with no change. */
export const ROOM_AGENTS_ONE_PER_PERSONA_KEY = "room_agents_one_per_persona";
const KEEPER = (x: string) => `(SELECT k.id FROM room_agents k WHERE k.book_id = ${x}.book_id AND k.persona_id = ${x}.persona_id
  ORDER BY coalesce(k.lease_at, 0) DESC, k.name = (SELECT p.name FROM agent_personas p WHERE p.id = k.persona_id) DESC, coalesce(k.bound_at, 0) DESC, k.id LIMIT 1)`;
const DUP = (x: string) => `${x}.persona_id IS NOT NULL AND EXISTS (SELECT 1 FROM room_agents o WHERE o.book_id = ${x}.book_id AND o.persona_id = ${x}.persona_id AND o.id != ${x}.id)`;
export const ROOM_AGENTS_ONE_PER_PERSONA = [
  `UPDATE room_agents SET on_ = (SELECT max(o.on_) FROM room_agents o WHERE o.book_id = room_agents.book_id AND o.persona_id = room_agents.persona_id)
   WHERE ${DUP("room_agents")} AND id = ${KEEPER("room_agents")}`,
  `UPDATE router_log SET to_ids = replace(to_ids, '"' || d.id || '"', '"' || d.keep || '"')
   FROM (SELECT ra.id, ra.book_id, ${KEEPER("ra")} AS keep FROM room_agents ra WHERE ${DUP("ra")}) d
   WHERE router_log.book_id = d.book_id AND d.id != d.keep AND instr(router_log.to_ids, '"' || d.id || '"') > 0`,
  `DELETE FROM room_agents WHERE ${DUP("room_agents")} AND id != ${KEEPER("room_agents")}`,
  ROOM_AGENTS_PERSONA_INDEX,
];

/** How far back ROOM_AGENTS_SWITCHES looks: a computer (as the app lists them), a session with no computer. */
export const ROOM_AGENTS_SWITCHES_SEEN = { machine: 14 * 86400_000, session: 30 * 86400_000 };

/** The move to the agent entity (schema_v k = AGENTS_ENTITY_KEY, owner Dec 2026), after every migration above. Every
 *  room_agents row (none is deleted) gets its agent: a row of `agents` with the id `a_` + the row's id without dashes
 *  (so it is the same on a second run), its machine, kind, role and runner group, and the session that the row held
 *  (its connection, raw session id, epoch, nonce, the connection that lost it). Then room_agents.agent_id points at it
 *  and is unique. A row whose agent_id is already an `a_` id is skipped, so it can run again with no change. Names are
 *  not touched: (person, room, name) was unique before (room_agents_name), so there is no duplicate to resolve. */
export const AGENTS_ENTITY_KEY = "agents_entity";
const ENTITY_ID = `'a_' || replace(ra.id, '-', '')`;
const NOT_ENTITY = (x: string) => `(${x}agent_id IS NULL OR ${x}agent_id NOT LIKE 'a!_%' ESCAPE '!')`;
export const AGENTS_ENTITY = [
  AGENTS_CONN_INDEX,
  `INSERT INTO agents (id, email, client, created_at, kind, machine_id, role, persona_id, conn_id, prev_conn_id, claude_session_id, epoch, state, started_at, nonce)
   SELECT ${ENTITY_ID}, ra.email, coalesce(ra.kind, 'claude'), coalesce(ra.bound_at, ra.lease_at, ?1), coalesce(ra.kind, 'claude'), ra.machine_id, ra.role, ra.persona_id,
     ra.agent_id, ra.prev_agent_id, ra.session_id, coalesce(ra.epoch, 0), CASE WHEN ra.agent_id IS NULL THEN 'idle' ELSE 'live' END, ra.bound_at, ra.seat_nonce
   FROM room_agents ra WHERE ${NOT_ENTITY("ra.")}
   ON CONFLICT(id) DO NOTHING`,
  `UPDATE room_agents SET agent_id = 'a_' || replace(id, '-', '') WHERE ${NOT_ENTITY("")}`,
  `CREATE UNIQUE INDEX IF NOT EXISTS room_agents_agent_one ON room_agents (agent_id)`,
];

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
