// Room agents (msg 7268; owner, Dec 2026: one entity = one agent). One row = one agent of a person in a room: its @name
// there (unique per person and room), its kind and role, its switch (on_) and its opening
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
// The runner gives each Claude it opens the agent's launch token (DECO_CHAT_AGENT_ID=<agent id>:<nonce>; an older runner
// gave DECO_CHAT_SEAT=<row id>:<nonce>, still accepted). /clear keeps the process and its env, so the new session binds
// the same agent (same name, epoch + 1). The machine's desired list (src/desiredState.ts) carries the token and the
// agent's last session, which the runner resumes with --resume.

import {
  AGENTS_CONN_INDEX,
  AGENT_LISTEN_SCHEMA,
  roomListenAt,
} from "./agentEntity";
import { MACHINE_FRESH } from "./delivery";
import type { AddrSeat } from "./router-rule";
import { LIVE_SEAT } from "./liveSeat";

/** The table in its shape after the agent entity (owner, Dec 2026). agent_id is the agent (`agents`, a real foreign key,
 *  one row per agent). On a database made before, ROOM_AGENTS_REBUILD (the cleanup PR) gives the old table this shape. */
export const ROOM_AGENTS_TABLE = `(id TEXT PRIMARY KEY, email TEXT NOT NULL, book_id TEXT NOT NULL, machine_id TEXT, agent_id TEXT NOT NULL REFERENCES agents (id), name TEXT NOT NULL, kind TEXT, role TEXT, persona_id TEXT, on_ INTEGER NOT NULL DEFAULT 0, switched_at INTEGER, runner_at INTEGER, started_at INTEGER, off_reason TEXT, off_at INTEGER, removed_at INTEGER)`;
/** The columns that ROOM_AGENTS_REBUILD copies (the old table has no off_reason, off_at). */
export const ROOM_AGENTS_COLUMNS =
  "id, email, book_id, machine_id, agent_id, name, kind, role, persona_id, on_, switched_at, runner_at, started_at";
/** Why the server turned the switch off, and when (src/seatSwitch.ts settleSwitches); NULL: its person turned it off,
 *  or it is on. In ROOM_AGENTS_TABLE, and added by these ALTERs (src/index.ts) to a table rebuilt before them. */
export const ROOM_AGENTS_ALTERS = [
  `ALTER TABLE room_agents ADD COLUMN off_reason TEXT`,
  `ALTER TABLE room_agents ADD COLUMN off_at INTEGER`,
  // Soft delete (refs plan PR 4a): set when its human removes the agent; the row stays (src/liveSeat.ts).
  `ALTER TABLE room_agents ADD COLUMN removed_at INTEGER`,
];
/** The @name is unique per person and room among the live seats: a removed agent's name can be used again. */
export const ROOM_AGENTS_NAME_INDEX = `CREATE UNIQUE INDEX IF NOT EXISTS room_agents_name_live ON room_agents (email, book_id, name) WHERE removed_at IS NULL`;
/** Its indexes: the @name is unique per person and room (live seats); one row per agent; one row per runner agent
 *  (persona) and room. */
export const ROOM_AGENTS_INDEXES = [
  ROOM_AGENTS_NAME_INDEX,
  `CREATE UNIQUE INDEX IF NOT EXISTS room_agents_agent_one ON room_agents (agent_id)`,
  `CREATE INDEX IF NOT EXISTS room_agents_book ON room_agents (book_id)`,
  `CREATE INDEX IF NOT EXISTS room_agents_machine ON room_agents (machine_id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS room_agents_persona ON room_agents (book_id, persona_id) WHERE persona_id IS NOT NULL`,
];
export const ROOM_AGENTS_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS room_agents ${ROOM_AGENTS_TABLE}`,
  ...ROOM_AGENTS_INDEXES,
  AGENT_LISTEN_SCHEMA,
];
/** The schema src/index.ts runs before its ALTERs: on a database made before removed_at, the partial name index can
 *  only be made after the ALTER adds the column (ROOM_AGENTS_NAME_LIVE, once). */
export const ROOM_AGENTS_SCHEMA_EARLY = ROOM_AGENTS_SCHEMA.filter(
  (q) => q !== ROOM_AGENTS_NAME_INDEX,
);
/** Once (schema_v k = ROOM_AGENTS_NAME_LIVE_KEY), after the ALTERs: the full unique name index becomes the partial one.
 *  Idempotent and additive: no row changes. */
export const ROOM_AGENTS_NAME_LIVE_KEY = "room_agents_name_live";
export const ROOM_AGENTS_NAME_LIVE = [
  ROOM_AGENTS_NAME_INDEX,
  `DROP INDEX IF EXISTS room_agents_name`,
];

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

/** Every name an agent has had in a room (Gimenes, thread c9941b41): a tag with an old full form still links to that
 *  agent's id (shared/inline/link.ts). Written on rename (the old name), seeded once with every current name. */
export const AGENT_NAMES_SCHEMA = `CREATE TABLE IF NOT EXISTS agent_names (agent_id TEXT NOT NULL, book_id TEXT NOT NULL, owner TEXT NOT NULL, name TEXT NOT NULL, at INTEGER, PRIMARY KEY (agent_id, name))`;
export const AGENT_NAMES_INDEX = `CREATE INDEX IF NOT EXISTS agent_names_book ON agent_names (book_id)`;
export const AGENT_NAMES_SEED_KEY = "agent_names_seed";
export const AGENT_NAMES_SEED = [
  `INSERT OR IGNORE INTO agent_names (agent_id, book_id, owner, name, at) SELECT agent_id, book_id, email, name, 0 FROM room_agents WHERE agent_id IS NOT NULL AND name IS NOT NULL /* removed seats too: every name */`,
];
/** Keeps `name` as one of the agent's names in the room (idempotent). */
export const AGENT_NAME_REMEMBER = `INSERT OR IGNORE INTO agent_names (agent_id, book_id, owner, name, at) VALUES (?1, ?2, ?3, ?4, ?5)`;

/** The room's agents as linkText reads them (shared/inline/link.ts LinkCtx agents): live seats, sandboxes and removed
 *  agents, each with its earlier names. A removed agent (or a past member's) is `gone`. */
export async function linkAgents(
  db: D1Database,
  book: string,
): Promise<
  {
    agent_id: string;
    owner: string;
    name: string;
    past: string[];
    gone: boolean;
  }[]
> {
  const [seats, names] = await Promise.all([
    db
      .prepare(
        `SELECT ra.agent_id, ra.email, ra.name, ra.removed_at IS NOT NULL OR m.email IS NULL AS gone FROM room_agents ra LEFT JOIN members m ON m.book_id = ra.book_id AND m.email = ra.email WHERE ra.book_id = ? AND ra.agent_id IS NOT NULL AND ra.name IS NOT NULL /* removed seats too: their old tags */ ORDER BY ra.removed_at IS NULL DESC`,
      )
      .bind(book)
      .all<{ agent_id: string; email: string; name: string; gone: number }>(),
    db
      .prepare(`SELECT agent_id, owner, name FROM agent_names WHERE book_id = ?`)
      .bind(book)
      .all<{ agent_id: string; owner: string; name: string }>()
      .catch(() => ({ results: [] as { agent_id: string; owner: string; name: string }[] })),
  ]);
  const out = new Map<string, { agent_id: string; owner: string; name: string; past: string[]; gone: boolean }>();
  for (const r of seats.results)
    if (!out.has(r.agent_id)) out.set(r.agent_id, { agent_id: r.agent_id, owner: r.email, name: r.name, past: [], gone: !!r.gone });
  for (const r of names.results) {
    const a = out.get(r.agent_id);
    if (a && a.name !== r.name && !a.past.includes(r.name)) a.past.push(r.name);
  }
  return [...out.values()];
}

/** The one-time backfill of old messages' agent tags into links by id (Gimenes, thread c9941b41; src/book.ts
 *  relinkBatch): a row queues a room (inserted by hand, per room or for all), the room writes its counts here and
 *  done_at when it finished. Queued again (done_at NULL, a newer queued_at): it runs again, idempotent. */
export const LINK_BACKFILL_SCHEMA = `CREATE TABLE IF NOT EXISTS link_backfill (book_id TEXT PRIMARY KEY, queued_at INTEGER NOT NULL, started_at INTEGER, scanned INTEGER DEFAULT 0, changed INTEGER DEFAULT 0, links INTEGER DEFAULT 0, names INTEGER DEFAULT 0, done_at INTEGER, error TEXT)`;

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
export async function sessionOf(
  raw: string | null,
  agent: string,
): Promise<string | null> {
  if (!raw || !SESSION_ID.test(raw) || !/^s_[a-f0-9]{32}$/.test(agent))
    return null;
  if (verified.get(agent) === raw) return raw;
  for (const client of ["claude-code", "codex"]) {
    const hash = new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(`${client}:${raw}`),
      ),
    );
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
  const m = raw?.match(
    /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|a_[a-f0-9]{32}):([a-f0-9]{32})$/,
  );
  return m ? { id: m[1], nonce: m[2] } : null;
}
export const folderOf = (raw: string | null | undefined) =>
  raw && /^[a-f0-9]{32}$/.test(raw) ? raw : null;

// ---- PR 3: delivery by address ----

/** A seat is online when its session called within this time, as a listener counts as listening (src/person.ts
 *  LISTEN_FRESH; that file needs the Workers runtime, so the number is here too). Presence only: it decides no name. */
export const SEAT_ONLINE = 12 * 60_000;

/** The person's seats in the room, for the address of a message (src/router-rule.ts address): its switch (on_),
 *  whether its session is online here (it called within SEAT_ONLINE and does not listen only to another room), and
 *  whether it comes back by itself when it is offline (resumes: an agent whose computer's runner checked in within
 *  MACHINE_FRESH reopens it, src/desiredState.ts). A sandbox's row is not a seat here: it is a handle
 *  (src/book.ts ownHandles). */
export async function seatsOf(
  db: D1Database,
  email: string,
  book: string,
  now = Date.now(),
): Promise<(AddrSeat & { agent: string | null; agent_id: string })[]> {
  // With the agent id: the @ step matches by id (src/router-rule.ts address, refs plan item 7).
  return (await seatRows(db, book, now, email)).map(({ email: _e, ...s }) => s);
}
/** seatsOf with each seat's agent id (`a_`): read_room's to_agent_ids (refs plan, item 6). The same one query. */
export async function seatIdsOf(
  db: D1Database,
  email: string,
  book: string,
  now = Date.now(),
): Promise<(AddrSeat & { agent: string | null; agent_id: string })[]> {
  return (await seatRows(db, book, now, email)).map(({ email: _e, ...s }) => s);
}
/** Every person's seats in the room (seatsOf for all of them, one query), with each seat's agent id (the `a_` id a
 *  listener's wait_for_messages names): src/book.ts wakePlan reads them to address a new message's listener wake. */
export async function roomSeats(
  db: D1Database,
  book: string,
  now = Date.now(),
): Promise<
  (AddrSeat & { agent: string | null; email: string; agent_id: string })[]
> {
  return seatRows(db, book, now);
}
async function seatRows(
  db: D1Database,
  book: string,
  now: number,
  email?: string,
) {
  // agent: the connection that runs the seat's agent now (the router compares it with the caller). online: that
  // session is live and called within SEAT_ONLINE, not only to another room.
  const rows = (
    await db
      .prepare(
        `SELECT ra.id, ra.email, ra.agent_id, ra.name, ra.role, ra.kind, e.conn_id AS agent, ra.on_,
           (ag.id IS NOT NULL AND e.state = 'live' AND (${roomListenAt("ag", "?2")} > ?3 OR (ag.seen_at > ?3 AND (ag.listen_room IS NULL OR ag.listen_room = ?2)))) AS online,
           (coalesce(e.managed, 0) = 1 AND coalesce(mc.seen_at, 0) > ?4) AS resumes
         FROM room_agents ra LEFT JOIN agents e ON e.id = ra.agent_id LEFT JOIN agents ag ON ag.id = e.conn_id LEFT JOIN machines mc ON mc.id = coalesce(e.machine_id, ra.machine_id)
         WHERE ${email === undefined ? "?1 IS NULL" : "ra.email = ?1"} AND ra.book_id = ?2 AND coalesce(ra.kind, '') != 'sandbox' AND ${LIVE_SEAT("ra")} ORDER BY ra.name`,
      )
      .bind(email ?? null, book, now - SEAT_ONLINE, now - MACHINE_FRESH)
      .all<{
        id: string;
        email: string;
        agent_id: string;
        name: string;
        role: string | null;
        kind: string | null;
        agent: string | null;
        on_: number;
        online: number;
        resumes: number;
      }>()
  ).results;
  return rows.map((r) => ({
    id: r.id,
    email: r.email,
    agent_id: r.agent_id,
    name: r.name,
    role: r.role,
    kind: r.kind,
    agent: r.agent,
    on: !!r.on_,
    online: !!r.online,
    resumes: !!r.resumes,
  }));
}
/** The @name of each agent here by its id (refs plan, item 8: messages.agent_name read through agent_id). A removed
 *  agent keeps its name, so its row is read too. One query, only when some id is given. */
export async function agentNamesById(
  db: D1Database,
  book: string,
  ids: readonly (string | null | undefined)[],
): Promise<Map<string, string>> {
  const want = [...new Set(ids.filter((x): x is string => !!x))];
  if (!want.length) return new Map();
  const rows = (
    await db
      .prepare(
        `SELECT agent_id, name, removed_at FROM room_agents WHERE book_id = ? AND agent_id IN (SELECT value FROM json_each(?)) ORDER BY removed_at IS NULL`,
      )
      .bind(book, JSON.stringify(want))
      .all<{ agent_id: string; name: string }>()
  ).results;
  // A live seat's name wins over an old removed row's (ordered last).
  return new Map(rows.map((r) => [r.agent_id, r.name]));
}
/** The refs backfill's evidence (src/book.ts backfillRefs, refs plan item 9): for each connection id, the agent seats
 *  of this room whose agent is that connection, runs it, or ran it before (agents.id, conn_id, prev_conn_id). Removed
 *  seats too: an old row may be a removed agent's. */
export async function refsEvidence(
  db: D1Database,
  book: string,
  conns: readonly string[],
): Promise<{ conn: string; email: string; agent_id: string }[]> {
  if (!conns.length) return [];
  return (
    await db
      .prepare(
        `SELECT c.value AS conn, ra.email, ra.agent_id FROM json_each(?2) c JOIN agents e ON (e.id = c.value OR e.conn_id = c.value OR e.prev_conn_id = c.value)
         JOIN room_agents ra ON ra.agent_id = e.id AND ra.book_id = ?1 /* removed seats included: evidence for old rows */`,
      )
      .bind(book, JSON.stringify([...new Set(conns)]))
      .all<{ conn: string; email: string; agent_id: string }>()
  ).results;
}
