// Delivery (Nov 2026): whether an agent wakes for a room's messages. A process that runs one of the person's agents
// (agents.persona_id, src/personas.ts) follows that agent's switch in the room (persona_rooms). Else, an agent opened
// by a machine follows its own switch when it has one (agent_rooms: a session opened by hand, Gimenes #6453), else that
// machine's switch (machine_rooms; none = the person's members.claude_on, a sandbox = on); a one-off agent (no machine)
// has its own (agent_rooms; none = on). Off = the agent is out of the room: listening skips the room for it, and
// read_room, post and ack refuse it there (offIn). Before that only listening skipped it, so a process that was in the
// room anyway (a Claude whose repo links the room, or one switched off mid-task) read "@claude-3 …" and answered as
// the agent its human had turned off. The SQL needs `ag` (agents), `m` (the agent's person's members row) and the
// room id.

/** Whether agent `p` (agent_personas, src/personas.ts), with its persona_rooms row `pr` and its person's members row
 *  `m`, is on in the room: its row; none = off, except the main agent a machine got at the migration, which follows
 *  "Ligar Claude" (members.claude_on) as the machine did. */
export const PERSONA_ON = `coalesce(pr.on_, CASE WHEN p.main = 1 THEN coalesce(m.claude_on, 1) ELSE 0 END)`;

/** LEFT JOINs that DELIVERS reads, for the room id expression `book` (e.g. `b.id`, `?1`). */
export const deliveryJoins = (book: string) =>
  `LEFT JOIN machine_rooms mr ON mr.machine_id = ag.machine_id AND mr.book_id = ${book}
   LEFT JOIN agent_rooms dr ON dr.agent = ag.id AND dr.book_id = ${book}
   LEFT JOIN agent_personas p ON p.id = ag.persona_id
   LEFT JOIN persona_rooms pr ON pr.persona_id = ag.persona_id AND pr.book_id = ${book}`;

/** 1 = deliver, 0 = muted. */
export const DELIVERS = `(CASE WHEN p.id IS NOT NULL THEN ${PERSONA_ON}
  WHEN ag.machine_id LIKE 'sb!_%' ESCAPE '!' THEN coalesce(mr.on_, 1)
  WHEN dr.delivery IS NOT NULL THEN dr.delivery
  WHEN ag.machine_id IS NOT NULL THEN coalesce(mr.on_, m.claude_on, 1)
  ELSE coalesce(dr.delivery, 1) END)`;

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

/** What read_room, post and ack answer an agent that is off in the room: no message, no cursor move. */
export const offAnswer = (room: string, name: string | null) => ({
  ok: false as const,
  room_id: room,
  off: true as const,
  error: `${name ? `@${name}` : "this agent"} is switched off in this room: your human turned it off in the room's agent list. You get no messages here and cannot post, ack or read here. Do not act on this room; if your human wants you here, they turn you on there.`,
});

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
