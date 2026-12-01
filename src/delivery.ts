// Delivery (Nov 2026; msg 7268 PR 5): whether an agent wakes for a room's messages. The only switch is the agent's seat
// in the room (room_agents.on_, src/roomAgents.ts): one row per agent of a person in a room, its id the key. Off = the
// agent is out of the room: listening skips the room for it, and the room tools refuse it there (offIn).
//
// A session with no seat in the room yet (it never read the room) gets the switch of the seat it will take: its
// agent's seat there (persona), else the switch of its machine there (on when a seat of that machine is on: "the
// machine's switch" is the seats on it, no table of its own), else (no machine: Claude.ai, an older CLI) a seat of the
// same kind with no machine. None = off, except a sandbox in its own room (on).
//
// No row = off (Gimenes, 29/11/2026): a new room, a room you join and a DM start with no agent on, and your human turns
// agents on per room in the web app (the agents list, "Ligar Claude", switch_claude).
//
// Before PR 5, four tables decided this (persona_rooms, machine_rooms, agent_rooms.delivery and members.claude_on).
// Nothing reads or writes them now; LEGACY_DELIVERS stays only for the one-time backfill of room_agents.

/** The kind of agent `ag` from its client, as the seats store it (shared/agentNames.ts baseName). */
const AG_KIND = `CASE WHEN ag.client LIKE '%codex%' THEN 'codex' ELSE 'claude' END`;

/** The LEFT JOIN that seatOn reads: the seat (`ra_d`) in the room with id expression `book` (e.g. `b.id`, `?1`) of the
 *  agent that connection `ag` runs there now (src/agentEntity.ts: the agent's conn_id). */
export const seatJoin = (book: string) =>
  `LEFT JOIN room_agents ra_d ON ra_d.book_id = ${book} AND ra_d.agent_id IN (SELECT e_d.id FROM agents e_d WHERE e_d.conn_id = ag.id)`;

/** 1 = deliver, 0 = muted, for agent `ag` in room `book` (with seatJoin): see the top of this file. With no seat of
 *  its own, the newest seat that it follows decides (a seat with no agent first, on a machine: the sessions opened by
 *  hand there). */
export const seatOn = (book: string) => `coalesce(ra_d.on_,
  CASE WHEN ag.persona_id IS NOT NULL THEN (SELECT max(x.on_) FROM room_agents x WHERE x.book_id = ${book} AND x.persona_id = ag.persona_id)
    ELSE (SELECT x.on_ FROM room_agents x WHERE x.book_id = ${book} AND x.email = ag.email
      AND (x.machine_id = ag.machine_id OR (ag.machine_id IS NULL AND x.machine_id IS NULL AND x.persona_id IS NULL AND x.kind = ${AG_KIND}))
      ORDER BY x.persona_id IS NULL DESC, coalesce((SELECT e.started_at FROM agents e WHERE e.id = x.agent_id), x.lease_at, x.bound_at, 0) DESC LIMIT 1) END,
  CASE WHEN ag.machine_id LIKE 'sb!_%' ESCAPE '!' THEN 1 ELSE 0 END)`;

/** The switch before room_agents (persona_rooms, then a sandbox, then agent_rooms.delivery, then machine_rooms). Only
 *  the one-time backfill (src/roomAgents.ts ROOM_AGENTS_BACKFILL) reads it, with legacyJoins. */
export const LEGACY_DELIVERS = `(CASE WHEN p.id IS NOT NULL THEN coalesce(pr.on_, 0)
  WHEN ag.machine_id LIKE 'sb!_%' ESCAPE '!' THEN coalesce(mr.on_, 1)
  WHEN dr.delivery IS NOT NULL THEN dr.delivery
  WHEN ag.machine_id IS NOT NULL THEN coalesce(mr.on_, 0)
  ELSE 0 END)`;
export const legacyJoins = (book: string) =>
  `LEFT JOIN machine_rooms mr ON mr.machine_id = ag.machine_id AND mr.book_id = ${book}
   LEFT JOIN agent_rooms dr ON dr.agent = ag.id AND dr.book_id = ${book}
   LEFT JOIN agent_personas p ON p.id = ag.persona_id
   LEFT JOIN persona_rooms pr ON pr.persona_id = ag.persona_id AND pr.book_id = ${book}`;

/** The one-time migration to "no row = off" (schema_v k = AGENTS_DEFAULT_OFF_KEY, src/index.ts). It writes an explicit
 *  on row only where the old default (no row, members.claude_on NULL or 1) made the switch on, and never replaces a
 *  row (INSERT OR IGNORE / only a NULL delivery):
 *  1. persona_rooms on_ = 1: each main agent of a person, in each room where that person pressed "Ligar Claude"
 *     (members.claude_on = 1). Only these: in a room with claude_on NULL the runner did not open the agent, and a row
 *     there would make it open a Claude in every room of the person.
 *  2. machine_rooms on_ = 1: each computer of a person (machines, and the machine ids of their agents; not sandboxes),
 *     in each room of that person with claude_on NULL or 1. This keeps the sessions opened by hand on that computer
 *     where they were delivered. The runner does not read this table for its room list, so no Claude opens.
 *  3. agent_rooms delivery = 1: each MCP session with no machine and no agent (Claude.ai, an older CLI) seen in the
 *     last 30 days, in each room of its person, where it has no delivery yet.
 *  Binds: ?1 = the oldest seen_at for step 3.
 *  It ran once in production before room_agents. It stays so that a new database runs the same steps in the same order
 *  before the room_agents backfill (on a new database these tables are empty). */
export const AGENTS_DEFAULT_OFF_KEY = "agents_default_off";
export const AGENTS_DEFAULT_OFF = [
  `INSERT OR IGNORE INTO persona_rooms (persona_id, book_id, on_)
   SELECT p.id, m.book_id, 1 FROM agent_personas p JOIN members m ON m.email = p.email WHERE p.main = 1 AND m.claude_on = 1`,
  `INSERT OR IGNORE INTO machine_rooms (machine_id, book_id, on_)
   SELECT x.id, m.book_id, 1 FROM (SELECT id, email FROM machines
     UNION SELECT machine_id, email FROM agents WHERE machine_id IS NOT NULL AND machine_id NOT LIKE 'sb!_%' ESCAPE '!') x
   JOIN members m ON m.email = x.email WHERE coalesce(m.claude_on, 1) = 1`,
  `INSERT INTO agent_rooms (agent, book_id, delivery)
   SELECT a.id, m.book_id, 1 FROM agents a JOIN members m ON m.email = a.email
   WHERE a.machine_id IS NULL AND a.persona_id IS NULL AND a.seen_at > ?1
   ON CONFLICT(agent, book_id) DO UPDATE SET delivery = 1 WHERE agent_rooms.delivery IS NULL`,
];
/** Step 3 looks this far back. */
export const AGENTS_DEFAULT_OFF_SEEN = 30 * 864e5;

/** The part of D1 that offIn and hasApp use (this file is also type-checked without the Workers types). */
type FirstDb = { prepare(sql: string): { bind(...values: unknown[]): { first<T>(): Promise<T | null> } } };

/** Whether agent `agent` (one MCP session) is switched off in room `book` (seatOn = 0): its @name there when it is
 *  (its seat's name, else its agent's), null when it is on. An agent with no row (not yet in agents,
 *  or its person not a member) is not off: the membership check refuses it elsewhere. */
export async function offIn(db: FirstDb, agent: string, book: string): Promise<{ name: string | null } | null> {
  const row = await db
    .prepare(
      `SELECT ${seatOn("?1")} AS d, coalesce(ra_d.name, (SELECT name FROM agent_personas WHERE id = ag.persona_id)) AS name
       FROM agents ag JOIN members m ON m.email = ag.email AND m.book_id = ?1 ${seatJoin("?1")} WHERE ag.id = ?2`,
    )
    .bind(book, agent)
    .first<{ d: number; name: string | null }>();
  return row?.d === 0 ? { name: row.name } : null;
}

/** The words an agent that is off in a room gets (offAnswer, and the CLI's listen prints them once). */
export const offWords = (name: string | null) =>
  `${name ? `@${name}` : "this agent"} is off in this room — your human can switch it on in the room's agents list`;

/** What a room tool answers an agent that is off in the room: no content, no cursor move. */
export const offAnswer = (room: string, name: string | null) => ({
  ok: false as const,
  room_id: room,
  off: true as const,
  error: offWords(name),
  next: "Do not act on this room. Tell your human once, in their language, that they can switch you on in the room's agents list if they want you there.",
});

/** Thrown by a room tool for an agent that is off in the room; the MCP handler answers offAnswer. */
export class OffRoom extends Error {
  constructor(
    readonly room: string,
    readonly agentName: string | null,
  ) {
    super(offWords(agentName));
  }
}

/** Machine ids the CLI makes (`m_` + 32 hex, machine.json in the CLI folder) and sandboxes (`sb_<sandbox id>`). */
export const MACHINE_ID = /^m_[a-f0-9]{32}$/;
export const sandboxMachine = (sandboxId: string) => `sb_${sandboxId}`;
/** A machine that checked in within this long is online. The runner asks claude_rooms at least every 5 min. */
export const MACHINE_FRESH = 7 * 60_000;

/** The person counts as set up (no "Instale o app", no app_hint) while one of their computers ran the runner (the
 *  app's, kind app; or `deco-chat herdr`, kind herdr or herdr-app) within this long (Gimenes #5843, #5960). A machine
 *  that only made CLI calls (kind cli) does not count. */
export const APP_FRESH = 30 * 864e5;
/** Binds (email, the oldest seen_at that counts). */
export const APP_SQL = `SELECT 1 AS x FROM machines WHERE email = ? AND kind IN ('app', 'herdr', 'herdr-app') AND seen_at > ? LIMIT 1`;
const appSeen = new Map<string, { at: number; app: boolean }>();
/** True when this person runs the deco.chat menu bar app on a computer. Cached per isolate for 10 min. */
export async function hasApp(db: FirstDb, email: string): Promise<boolean> {
  const hit = appSeen.get(email);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.app;
  const row = await db
    .prepare(APP_SQL)
    .bind(email, Date.now() - APP_FRESH)
    .first<{ x: number }>();
  if (appSeen.size > 20_000) appSeen.clear();
  appSeen.set(email, { at: Date.now(), app: !!row });
  return !!row;
}
/** A runner in the app just checked in: this isolate stops answering from an old "no app". */
export const appCheckedIn = (email: string) => appSeen.set(email, { at: Date.now(), app: true });
