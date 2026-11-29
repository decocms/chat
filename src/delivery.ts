// Delivery (Nov 2026): whether an agent wakes for a room's messages. A process that runs one of the person's agents
// (agents.persona_id, src/personas.ts) follows that agent's switch in the room (persona_rooms). Else, an agent opened
// by a machine follows its own switch when it has one (agent_rooms: a session opened by hand, Gimenes #6453), else that
// machine's switch (machine_rooms; a sandbox = on); a one-off agent (no machine) has its own (agent_rooms). Off = the
// agent is out of the room: listening skips the room for it, and the room tools refuse it there (offIn). Before that
// only listening skipped it, so a process that was in the room anyway (a Claude whose repo links the room, or one
// switched off mid-task) read "@claude-3 …" and answered as the agent its human had turned off. The SQL needs `ag`
// (agents), `m` (the agent's person's members row) and the room id.
//
// No row = off (Gimenes, 29/11/2026). Running the CLI or the app only makes a computer a possible target: a new room, a
// room you join and a DM start with no agent on, and your human turns agents on per room and per machine in the web
// app (the agents list, "Ligar Claude", switch_claude). Only a sandbox you make in a room is on there by default.
// Before, no row was on (members.claude_on NULL counted as on): AGENTS_DEFAULT_OFF wrote a row for each switch that
// was on that way, so the rooms that had an agent keep it.

/** Whether agent `p` (agent_personas, src/personas.ts), with its persona_rooms row `pr`, is on in the room: its row;
 *  none = off. */
export const PERSONA_ON = `coalesce(pr.on_, 0)`;

/** LEFT JOINs that DELIVERS reads, for the room id expression `book` (e.g. `b.id`, `?1`). */
export const deliveryJoins = (book: string) =>
  `LEFT JOIN machine_rooms mr ON mr.machine_id = ag.machine_id AND mr.book_id = ${book}
   LEFT JOIN agent_rooms dr ON dr.agent = ag.id AND dr.book_id = ${book}
   LEFT JOIN agent_personas p ON p.id = ag.persona_id
   LEFT JOIN persona_rooms pr ON pr.persona_id = ag.persona_id AND pr.book_id = ${book}`;

/** 1 = deliver, 0 = muted. No row = 0, except a sandbox in its own room. */
export const DELIVERS = `(CASE WHEN p.id IS NOT NULL THEN ${PERSONA_ON}
  WHEN ag.machine_id LIKE 'sb!_%' ESCAPE '!' THEN coalesce(mr.on_, 1)
  WHEN dr.delivery IS NOT NULL THEN dr.delivery
  WHEN ag.machine_id IS NOT NULL THEN coalesce(mr.on_, 0)
  ELSE 0 END)`;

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
 *  Binds: ?1 = the oldest seen_at for step 3. */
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

/** A new MCP session with no machine and no agent (a new Claude.ai conversation, an older CLI): it takes the switches
 *  of the newest earlier session of the same person and client, so "on" in a room stays on for that client's next
 *  sessions. Binds (new agent id, email, client). */
export const INHERIT_DELIVERY = `INSERT OR IGNORE INTO agent_rooms (agent, book_id, delivery)
  SELECT ?1, book_id, delivery FROM (
    SELECT dr.book_id, dr.delivery, max(a.seen_at) FROM agent_rooms dr JOIN agents a ON a.id = dr.agent
    WHERE a.email = ?2 AND a.client = ?3 AND a.id != ?1 AND a.machine_id IS NULL AND a.persona_id IS NULL AND dr.delivery IS NOT NULL
    GROUP BY dr.book_id)`;

/** "Ligar Claude" / "Desligar" (POST /api/books/:id/claude, switch_claude): the person's switch for the room
 *  (members.claude_on, which the runner reads for its room list) and, explicitly, the switch of each of their main
 *  agents and computers there. Before, claude_on was only the default for those with no row. Binds (room, email, 0|1). */
export const CLAUDE_SWITCH = [
  `UPDATE members SET claude_on = ?3 WHERE book_id = ?1 AND email = ?2`,
  `INSERT OR REPLACE INTO persona_rooms (persona_id, book_id, on_) SELECT id, ?1, ?3 FROM agent_personas WHERE email = ?2 AND main = 1`,
  `INSERT OR REPLACE INTO machine_rooms (machine_id, book_id, on_) SELECT id, ?1, ?3 FROM machines WHERE email = ?2`,
];

/** The part of D1 that offIn and hasApp use (this file is also type-checked without the Workers types). */
type FirstDb = { prepare(sql: string): { bind(...values: unknown[]): { first<T>(): Promise<T | null> } } };

/** Whether agent `agent` (one MCP session) is switched off in room `book` (DELIVERS = 0): its @name there when it is
 *  (its agent's name, else the name it took in the room), null when it is on. An agent with no row (not yet in agents,
 *  or its person not a member) is not off: the membership check refuses it elsewhere. */
export async function offIn(db: FirstDb, agent: string, book: string): Promise<{ name: string | null } | null> {
  const row = await db
    .prepare(
      `SELECT ${DELIVERS} AS d, coalesce(p.name, dr.name) AS name FROM agents ag JOIN members m ON m.email = ag.email AND m.book_id = ?1
       ${deliveryJoins("?1")} WHERE ag.id = ?2`,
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
