// Room agents (msg 7268; owner, Dec 2026: one entity = one agent). One row = one agent of a person in a room: its @name
// there (unique per person and room), its kind and role, its switch (on_) and its opening
// stages (switched_at, runner_at, started_at). agent_id points at the agent (`agents`, id `a_…`, one per row): where it
// runs and its current session live there (src/agentEntity.ts).
//
// This table is the only source of truth for a person's agents in a room. Delivery (src/delivery.ts seatOn), the names
// (src/agentNames.ts selfIn), the router's address (seatsOf) and every view of the app (GET /api/books/:id/agents) read
// it, and every switch of the app writes on_ here (src/seatSwitch.ts).
//
// Columns from before the agent entity (session_id, prev_agent_id, epoch, lease_at, bound_at, seat_nonce) are not read
// or written any more.
//
// The runner gives each Claude it opens the agent's launch token (DECO_CHAT_AGENT_ID=<agent id>:<nonce>; an older runner
// gave DECO_CHAT_SEAT=<row id>:<nonce>, still accepted). /clear keeps the process and its env, so the new session binds
// the same agent (same name, epoch + 1). The machine's desired list (src/desiredState.ts) carries the token and the
// agent's last session, which the runner resumes with --resume.

import { AGENT_LISTEN_SCHEMA, roomListenAt } from "./agentEntity";
import { MACHINE_FRESH, seatJoin, seatOn } from "./delivery";
import type { AddrSeat } from "./router-rule";
import { LIVE_SEAT } from "./liveSeat";
import { CHANNEL_KIND } from "../shared/channelBot";

/** The table in its shape after the agent entity (owner, Dec 2026). agent_id is the agent (`agents`, a real foreign key,
 *  one row per agent). */
export const ROOM_AGENTS_TABLE = `(id TEXT PRIMARY KEY, email TEXT NOT NULL, book_id TEXT NOT NULL, machine_id TEXT, agent_id TEXT NOT NULL REFERENCES agents (id), name TEXT NOT NULL, kind TEXT, role TEXT, persona_id TEXT, on_ INTEGER NOT NULL DEFAULT 0, switched_at INTEGER, runner_at INTEGER, started_at INTEGER, off_reason TEXT, off_at INTEGER, removed_at INTEGER, avatar INTEGER, off_detail TEXT, retries INTEGER)`;
/** Why its agent last failed, and when (src/switchSettle.ts settleSwitches); NULL: none since its person last
 *  switched it. Older rows: why the server turned the switch off (it no longer does). In ROOM_AGENTS_TABLE, and added by these ALTERs (src/index.ts) to a table rebuilt before them. */
export const ROOM_AGENTS_ALTERS = [
  `ALTER TABLE room_agents ADD COLUMN off_reason TEXT`,
  `ALTER TABLE room_agents ADD COLUMN off_at INTEGER`,
  // Soft delete (refs plan PR 4a): set when its human removes the agent; the row stays (src/liveSeat.ts).
  `ALTER TABLE room_agents ADD COLUMN removed_at INTEGER`,
  // The version of its picture (R2 agent-avatars/<agent id>, src/agentAdmin.ts setAgentAvatar); NULL: none.
  `ALTER TABLE room_agents ADD COLUMN avatar INTEGER`,
  // What its runner's terminal showed when it gave up opening it (src/desiredState.ts `gave_up`); read only with off_reason.
  `ALTER TABLE room_agents ADD COLUMN off_detail TEXT`,
  // How many times in a row the server opened its runner's agent again after it failed (src/switchSettle.ts); 0 when it
  // listens, or its person or its machine's return turns it on again.
  `ALTER TABLE room_agents ADD COLUMN retries INTEGER`,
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
/** The indexes that ROOM_SESSIONS_SQL reads its candidates with (src/index.ts POST_ALTERS: seen_at and listening_at
 *  come from ALTERs). */
export const ROOM_SESSIONS_INDEXES = [
  `CREATE INDEX IF NOT EXISTS agent_reads_book_seen ON agent_reads (book_id, seen_at)`,
  `CREATE INDEX IF NOT EXISTS agents_listening ON agents (listening_at)`,
  `CREATE INDEX IF NOT EXISTS agent_listeners_book ON agent_listeners (book_id, listening_at)`,
];
/** listen_room for the app: NULL is global only while the legacy global heartbeat is fresh. The hub clears both legacy
 *  fields when one room stops; another room can still have a fresh agent_listeners row, which must keep its own room
 *  label. */
const LISTEN_ROOM = `CASE WHEN ag.listen_room IS NULL AND coalesce(ag.listening_at, 0) > ?2 THEN NULL
    WHEN ${roomListenAt("ag", "?1")} > ?2 THEN ?1 ELSE ag.listen_room END`;
/** The sessions that can pass ROOM_SESSIONS_SQL's WHERE: a fresh listener of the room, a fresh legacy listener of
 *  this room or of all rooms (listen_room NULL), a reader here in the last 14 days. UNION ALL, not UNION: IN does not
 *  need the three parts without repeats, and for UNION D1's planner merges sorted parts, so it read `agents` in id
 *  order (SCAN la, ~12.5k rows per call) and not agents_listening. A legacy listener of another room passes the WHERE
 *  only by the other two parts (roomListenAt is 0 for it), so it is left out here: about 63 of the 64 fresh ones,
 *  each a session lookup and a members check that failed (~375 → ~220 rows a call, Dec 2026). */
export const ROOM_SESSION_CANDIDATES = `ag.id IN (SELECT al.agent FROM agent_listeners al WHERE al.book_id = ?1 AND al.listening_at > ?2
      UNION ALL SELECT la.id FROM agents la WHERE la.listening_at > ?2 AND (la.listen_room IS NULL OR la.listen_room = ?1)
      UNION ALL SELECT rr.agent FROM agent_reads rr WHERE rr.book_id = ?1 AND rr.seen_at > ?5 AND (rr.seen_at > ?3 OR rr.email = ?4))`;
/** The sessions connected to room ?1 (GET /api/books/:id/agents): listening to it (or to all their rooms) since ?2, or
 *  that read/posted here since ?3. Person ?4's also when they were here since ?5 (14 days): a Claude of yours that
 *  stopped (or now listens in another room) shows as "seen …", not as "no agent here yet" with the setup. Not every
 *  Claude of yours listening anywhere: with herdr that's one per room, and every room listed all of them (Gui #3100,
 *  17 rows).
 *
 *  ROOM_SESSION_CANDIDATES lists the few sessions that can pass the WHERE, each from its own index (ROOM_SESSIONS_INDEXES): a
 *  fresh room listener, a fresh legacy listener, a recent reader here. Without it the query read every session of
 *  every member (members → agents_email), ~11k rows per call in the largest rooms. The WHERE itself is unchanged, so
 *  the rows are the same (scripts/room-sessions.test.ts). The readers come from one range of agent_reads_book_seen
 *  (?5 ≤ ?3: the room's reads of the last 14 days, ≤150 rows in production), not from agent_reads_email: your own
 *  reads of a room can be thousands of old sessions. */
export const ROOM_SESSIONS_SQL = `SELECT ag.id, ag.client, ag.machine_id, ra_d.agent_id, ag.role, ra_d.name, ag.email, coalesce(ag.model, ag.client) AS who, ag.repo, ag.seen_at, ${roomListenAt("ag", "?1")} AS listening_at,
    ${LISTEN_ROOM} AS listen_room, ag.ctx_tokens, ag.ctx_window, ag.ctx_at, ag.ctx_limits, r.seen_at AS here_at, lb.title AS listen_title, ${seatOn("?1")} AS delivers
  FROM agents ag JOIN members m ON m.email = ag.email AND m.book_id = ?1
  LEFT JOIN agent_reads r ON r.agent = ag.id AND r.book_id = ?1
  LEFT JOIN books lb ON lb.id = ${LISTEN_ROOM}
  ${seatJoin("?1")}
  WHERE ${ROOM_SESSION_CANDIDATES} AND substr(ag.id, 1, 2) != 'n_' AND ((${roomListenAt("ag", "?1")} > ?2) OR r.seen_at > ?3
    OR (ag.email = ?4 AND r.seen_at > ?5))
  ORDER BY ag.seen_at DESC LIMIT 40`;
/** Every name an agent has had in a room (Gimenes, thread c9941b41): a tag with an old full form still links to that
 *  agent's id (shared/inline/link.ts). Written on rename (the old name). */
export const AGENT_NAMES_SCHEMA = `CREATE TABLE IF NOT EXISTS agent_names (agent_id TEXT NOT NULL, book_id TEXT NOT NULL, owner TEXT NOT NULL, name TEXT NOT NULL, at INTEGER, PRIMARY KEY (agent_id, name))`;
export const AGENT_NAMES_INDEX = `CREATE INDEX IF NOT EXISTS agent_names_book ON agent_names (book_id)`;
/** Keeps `name` as one of the agent's names in the room (idempotent). */
export const AGENT_NAME_REMEMBER = `INSERT OR IGNORE INTO agent_names (agent_id, book_id, owner, name, at) VALUES (?1, ?2, ?3, ?4, ?5)`;

/** The room's agents as linkText reads them (shared/inline/link.ts LinkCtx agents): live seats, sandboxes and removed
 *  agents, each with its earlier names. A removed agent (or a past member's) is `gone`; a channel bot is in no room's
 *  members, so only its removal makes it gone. */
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
        `SELECT ra.agent_id, ra.email, ra.name, ra.removed_at IS NOT NULL OR (m.email IS NULL AND coalesce(ra.kind, '') != '${CHANNEL_KIND}') AS gone FROM room_agents ra LEFT JOIN members m ON m.book_id = ra.book_id AND m.email = ra.email WHERE ra.book_id = ? AND ra.agent_id IS NOT NULL AND ra.name IS NOT NULL /* removed seats too: their old tags */ ORDER BY ra.removed_at IS NULL DESC`,
      )
      .bind(book)
      .all<{ agent_id: string; email: string; name: string; gone: number }>(),
    db
      .prepare(
        `SELECT agent_id, owner, name FROM agent_names WHERE book_id = ?`,
      )
      .bind(book)
      .all<{ agent_id: string; owner: string; name: string }>()
      .catch(() => ({
        results: [] as { agent_id: string; owner: string; name: string }[],
      })),
  ]);
  const out = new Map<
    string,
    {
      agent_id: string;
      owner: string;
      name: string;
      past: string[];
      gone: boolean;
    }
  >();
  for (const r of seats.results)
    if (!out.has(r.agent_id))
      out.set(r.agent_id, {
        agent_id: r.agent_id,
        owner: r.email,
        name: r.name,
        past: [],
        gone: !!r.gone,
      });
  for (const r of names.results) {
    const a = out.get(r.agent_id);
    if (a && a.name !== r.name && !a.past.includes(r.name)) a.past.push(r.name);
  }
  return [...out.values()];
}

// ---- the session headers ----

/** The raw session id that the CLI sends (x-deco-chat-session): Claude Code's CLAUDE_CODE_SESSION_ID, Codex's
 *  CODEX_THREAD_ID, or `opencode:` and OpenCode's OPENCODE_SESSION_ID. Kept only when it is the session of this agent (agent id = s_ + sha256 of "<client>:<session>",
 *  cli/deco-chat.ts agentId), so a caller cannot take another session's seat with its id. */
export const SESSION_HEADER = "x-deco-chat-session";
const SESSION_ID = /^(opencode:)?([\w-]{8,80})$/;
/** The client that a verified session is of, as its agent id was hashed. */
export type SessionClient = "claude-code" | "codex" | "opencode";
export type VerifiedSession = { id: string; client: SessionClient };
const verified = new Map<string, VerifiedSession>();
/** The session of the header when it is this agent's, with its client. `id` is the client's own id, with no prefix: the
 *  runner resumes it. */
export async function verifiedSession(
  raw: string | null,
  agent: string,
): Promise<VerifiedSession | null> {
  const m = raw?.match(SESSION_ID);
  if (!m || !/^s_[a-f0-9]{32}$/.test(agent)) return null;
  const id = m[2]!;
  const known = verified.get(agent);
  if (known?.id === id && (!m[1] || known.client === "opencode")) return known;
  const clients: readonly SessionClient[] = m[1]
    ? ["opencode"]
    : ["claude-code", "codex", "opencode"];
  for (const client of clients) {
    const hash = new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(`${client}:${id}`),
      ),
    );
    const hex = [...hash].map((b) => b.toString(16).padStart(2, "0")).join("");
    if (`s_${hex.slice(0, 32)}` === agent) {
      if (verified.size > 20_000) verified.clear();
      const session = { id, client };
      verified.set(agent, session);
      return session;
    }
  }
  return null;
}
export const sessionOf = async (raw: string | null, agent: string) =>
  (await verifiedSession(raw, agent))?.id ?? null;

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
        // A webhook's bot (src/hooks.ts) has a slug for its @name; its display name, the one drawn on its lines, is the hook's.
        `SELECT agent_id, coalesce((SELECT h.name FROM thread_hooks h WHERE h.agent_id = room_agents.agent_id), name) AS name, removed_at FROM room_agents WHERE book_id = ? AND agent_id IN (SELECT value FROM json_each(?)) ORDER BY removed_at IS NULL`,
      )
      .bind(book, JSON.stringify(want))
      .all<{ agent_id: string; name: string }>()
  ).results;
  // A live seat's name wins over an old removed row's (ordered last).
  return new Map(rows.map((r) => [r.agent_id, r.name]));
}
