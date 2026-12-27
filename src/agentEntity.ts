// The agent (owner, Dec 2026: "one entity = one agent, and sessions bind to it"). An agent is one row of `agents` with an
// `a_` id, and exactly one row of `room_agents` points at it (room_agents.agent_id, unique): the agent lives in one room.
// The room row holds what is the room's: the @name (unique per person and room) and the switch (on_). The agent row
// holds what does not change (owner, kind, machine, and the folder of an agent opened by hand) and its current session:
// the MCP connection that runs it now (conn_id, an `s_` row of `agents`), the raw Claude Code / Codex session id, the
// epoch, the state (idle, live, down, ended) and the CLI version.
//
// The other rows of `agents` (ids `s_…`, `c_…`) are connections: one per Claude session or MCP client, as before. They
// keep what is per process (read cursors, context, listening_at). A connection is bound to at most one agent per room.
//
// Rules (owner decisions, Dec 2026):
// - The @name is given once, when the agent is made (the first free one of its kind or role for its person in the
//   room), and changes only by an explicit rename of a person. Nothing renames an agent when a session binds it.
// - A new session of an agent supersedes the live one: epoch + 1, and the old connection is told `evicted` at its next
//   call. A connection that is older than the agent's live session never takes it back (only an explicit --take).
// - One machine per agent: a session on another machine is refused ("this agent runs on <machine>; move it in the UI").
// - A session opened by hand (no agent token from the runner) binds the agent of its (room, machine, folder). /clear
//   or a new Claude in the same folder comes back to the same agent and name.
// - A session is never given a new agent (Gimenes, Dec 2026: the backend is authoritative). With no agent of its token,
//   its folder or an explicit --take, it is not linked: no @name, no "ouvindo", no delivery. One exception (Viktor,
//   thread 84a670d1): a new session that listens in a room where its person has no agent of its
//   kind yet gets that person's first agent of that kind there (adoptAgent).

import { freeName } from "../shared/agentNames";
import { agentClashes, agentFullName, agentLabel, ownerHandle } from "../shared/refs";
import { namesRoom, type NamesDb } from "./refsNames";
import { LIVE_SEAT } from "./liveSeat";
import type { SessionClient } from "./roomAgents";

/** The part of D1 this file uses (it is also type-checked without the Workers types, for its tests). */
type Stmt = {
  bind(...values: unknown[]): Stmt;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number } }>;
};
export type AgentDb = { prepare(sql: string): Stmt };

/** An agent's id. */
export const AGENT_ID = /^a_[a-f0-9]{32}$/;
const hex = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");
export const newAgentId = () => `a_${hex(16)}`;
/** The secret part of the token that the runner puts in the env of the agent it opens (DECO_CHAT_AGENT). */
export const newNonce = () => hex(16);

/** The columns that make an `agents` row an agent (added to the table, src/index.ts ALTERS). */
export const AGENT_ENTITY_ALTERS = [
  `ALTER TABLE agents ADD COLUMN kind TEXT`,
  `ALTER TABLE agents ADD COLUMN folder TEXT`,
  `ALTER TABLE agents ADD COLUMN claude_session_id TEXT`,
  `ALTER TABLE agents ADD COLUMN conn_id TEXT`,
  `ALTER TABLE agents ADD COLUMN prev_conn_id TEXT`,
  `ALTER TABLE agents ADD COLUMN epoch INTEGER`,
  `ALTER TABLE agents ADD COLUMN state TEXT`,
  `ALTER TABLE agents ADD COLUMN cli_version TEXT`,
  `ALTER TABLE agents ADD COLUMN started_at INTEGER`,
  `ALTER TABLE agents ADD COLUMN ended_at INTEGER`,
  `ALTER TABLE agents ADD COLUMN end_reason TEXT`,
  `ALTER TABLE agents ADD COLUMN nonce TEXT`,
  // A removed agent (its human deleted it in the app) keeps its row, with its room and its last name, so the Claude that
  // ran it is told it was removed (removedIn) and stops, instead of binding a new agent.
  `ALTER TABLE agents ADD COLUMN book_id TEXT`,
  `ALTER TABLE agents ADD COLUMN name TEXT`,
  // An agent that a machine's runner opens (added in the app for a machine), never a session opened by hand: only these
  // are in the machine's desired list (src/desiredState.ts).
  `ALTER TABLE agents ADD COLUMN managed INTEGER`,
  // The launch epoch: a switch that turns the agent on, and "retry", add one (and give it a new token), so the runner
  // reopens a terminal that an older launch opened.
  `ALTER TABLE agents ADD COLUMN launch_epoch INTEGER`,
  // Why its runner could not kill a removed agent (end_reason 'kill_failed': a pid still ran after SIGKILL), for the app.
  `ALTER TABLE agents ADD COLUMN end_error TEXT`,
];
/** Made after the ALTERs above add conn_id (src/index.ts POST_ALTERS). */
export const AGENTS_CONN_INDEX = `CREATE INDEX IF NOT EXISTS agents_conn ON agents (conn_id)`;
/** removedIn finds a removed agent by its launch token's nonce (src/index.ts POST_ALTERS). Partial: most rows have none. */
export const AGENTS_NONCE_INDEX = `CREATE INDEX IF NOT EXISTS agents_nonce ON agents (nonce) WHERE nonce IS NOT NULL`;

export type AgentState = "idle" | "live" | "down" | "ended";

/** An agent with its room row. */
export type AgentRow = {
  id: string;
  email: string;
  kind: string | null;
  machine_id: string | null;
  folder: string | null;
  managed: number;
  role: string | null;
  conn_id: string | null;
  prev_conn_id: string | null;
  claude_session_id: string | null;
  epoch: number;
  state: AgentState | null;
  started_at: number | null;
  nonce: string | null;
  room_agent_id: string;
  book_id: string;
  name: string;
  on_: number;
};
const ROW = `SELECT e.id, ra.email, coalesce(e.kind, ra.kind) AS kind, e.machine_id, e.folder, coalesce(e.managed, 0) AS managed, ra.role, e.conn_id, e.prev_conn_id,
  e.claude_session_id, coalesce(e.epoch, 0) AS epoch, e.state, e.started_at, e.nonce, ra.id AS room_agent_id, ra.book_id, ra.name, ra.on_
  FROM room_agents ra JOIN agents e ON e.id = ra.agent_id AND ${LIVE_SEAT("ra")}`;
const rowWhere = (db: AgentDb, where: string, ...binds: unknown[]) =>
  db
    .prepare(`${ROW} WHERE ${where}`)
    .bind(...binds)
    .first<AgentRow>();

/** A new agent and its room row, with the first free name after `s.name` among its person's names in the room. Atomic:
 *  the room row's unique indexes (person, room, name; one row per agent) decide a race, and
 *  the loser tries the next name. `existing`: an agent that already stands for this one (checked before each try). */
export async function createRoomAgent(
  db: AgentDb,
  s: {
    email: string;
    book: string;
    name: string;
    kind: string;
    machine: string | null;
    folder?: string | null;
    role?: string | null;
    on: boolean;
    /** An agent that the machine's runner opens (src/desiredState.ts); it gets a launch token. */
    managed?: boolean;
    /** The connection that runs it from the start. */
    conn?: string | null;
    session?: string | null;
    cli?: string | null;
    /** Exactly this name: when it is taken, no agent (the caller said which name, src/agentAdmin.ts). */
    exact?: boolean;
    existing?: () => Promise<AgentRow | null>;
  },
  now = Date.now(),
): Promise<AgentRow | null> {
  for (let i = 0; i < 8; i++) {
    const had = await s.existing?.();
    if (had) return had;
    const taken = (await db.prepare(`SELECT name FROM room_agents WHERE email = ? AND book_id = ? AND ${LIVE_SEAT()}`).bind(s.email, s.book).all<{ name: string }>()).results.map((r) => r.name);
    // A name the room picks skips one whose full form clashes (refs plan PR 3); an exact name was checked by its caller.
    const names = s.exact ? null : await namesRoom(db as unknown as NamesDb, s.book);
    const clashes = (n: string) => !!names && agentClashes(names, { email: s.email, name: n }).length > 0;
    const id = newAgentId(),
      raId = crypto.randomUUID();
    const conn = s.conn ?? null;
    await db
      .prepare(
        `INSERT INTO agents (id, email, client, created_at, kind, machine_id, folder, managed, role, conn_id, claude_session_id, epoch, state, started_at, nonce, cli_version, launch_epoch)
         VALUES (?1, ?2, ?3, ?4, ?3, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, 0)`,
      )
      .bind(id, s.email, s.kind, now, s.machine, s.folder ?? null, s.managed ? 1 : 0, s.role ?? null, conn, s.session ?? null, conn ? 1 : 0, conn ? "live" : "idle", conn ? now : null, s.managed ? newNonce() : null, s.cli ?? null)
      .run();
    const r = await db
      .prepare(
        `INSERT INTO room_agents (id, email, book_id, machine_id, agent_id, name, kind, role, on_, switched_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
      )
      .bind(raId, s.email, s.book, s.machine, id, s.exact ? s.name : freeName(s.name, taken, clashes), s.kind, s.role ?? null, s.on ? 1 : 0, s.on ? now : null)
      .run();
    if (r.meta.changes) {
      if (conn) await releaseOthers(db, conn, id, s.book, now);
      return rowWhere(db, `ra.id = ?`, raId);
    }
    await db.prepare(`DELETE FROM agents WHERE id = ?`).bind(id).run();
    if (s.exact) return null;
  }
  return null;
}

/** A connection binds at most one agent per room: when it binds `keep`, its other agents in the room go idle. */
const releaseOthers = (db: AgentDb, conn: string, keep: string, book: string, now: number) =>
  db
    .prepare(
      `UPDATE agents SET conn_id = NULL, state = 'idle', ended_at = ?1, end_reason = 'moved'
       WHERE conn_id = ?2 AND id != ?3 AND id IN (SELECT agent_id FROM room_agents WHERE book_id = ?4 AND ${LIVE_SEAT()})`,
    )
    .bind(now, conn, keep, book)
    .run();

/** The connection that calls: who it is and what it says about itself. */
export type Conn = {
  email: string;
  /** Its `agents` row (s_…, c_…). */
  conn: string;
  /** The raw Claude Code / Codex / OpenCode session id (x-deco-chat-session), when the CLI sent one. */
  session: string | null;
  /** The client that session is of, when it was verified (src/roomAgents.ts verifiedSession). */
  client?: SessionClient | null;
  machine: string | null;
  /** The folder it runs in, as a hash (x-deco-chat-folder), when the CLI sent one. */
  folder: string | null;
  kind: string;
  role: string | null;
  cli: string | null;
  /** The agent its runner opened it for (DECO_CHAT_AGENT, or the old DECO_CHAT_SEAT): an agent id or its room row id. */
  token: { id: string; nonce: string } | null;
  /** When its connection row was made: an older connection never takes an agent from a newer live one. */
  created: number | null;
  /** The switch of a new agent made for it. */
  on: boolean;
};

/** A session on another machine (owner decision 3). */
export class AgentRefused extends Error {}
export const otherMachineWords = (machine: string) => `this agent runs on ${machine}; move it in the UI`;

/** Binds the connection to `a` as its new session: epoch + 1, the old connection is superseded. False when another
 *  session bound it first (the epoch moved). */
async function claim(db: AgentDb, a: AgentRow, c: Conn, now: number): Promise<boolean> {
  const r = await db
    .prepare(
      `UPDATE agents SET prev_conn_id = CASE WHEN conn_id IS NULL THEN prev_conn_id ELSE conn_id END, conn_id = ?1, epoch = coalesce(epoch, 0) + 1,
         claude_session_id = ?2, state = 'live', started_at = ?3, ended_at = NULL, end_reason = NULL, cli_version = coalesce(?4, cli_version),
         machine_id = coalesce(machine_id, ?5)
       WHERE id = ?6 AND coalesce(epoch, 0) = ?7`,
    )
    .bind(c.conn, c.session, now, c.cli, c.machine, a.id, a.epoch)
    .run();
  if (!r.meta.changes) return false;
  await releaseOthers(db, c.conn, a.id, a.book_id, now);
  await rearm(db, a.id, now);
  return true;
}

/** A session runs an agent opened by hand again (it binds it, or it calls again after it ended): the switch that the
 *  server turned off because nobody ran it (src/seatSwitch.ts settleSwitches, off_reason set) is on again, so a Claude
 *  opened in that folder listens as before. A switch that its person turned off (off_reason NULL) stays off. An agent
 *  that a runner opens is not turned on here: its person turns it on, and that is a new launch. */
async function rearm(db: AgentDb, agent: string, now: number): Promise<void> {
  await db
    .prepare(
      `UPDATE room_agents SET on_ = 1, switched_at = ?1, runner_at = NULL, started_at = NULL, off_reason = NULL, off_at = NULL
       WHERE agent_id = ?2 AND on_ = 0 AND off_reason IS NOT NULL AND agent_id IN (SELECT id FROM agents WHERE id = ?2 AND coalesce(managed, 0) = 0)`,
    )
    .bind(now, agent)
    .run();
}

/** The agent's live connection calls again: it is live, with its newest session id, version and machine. */
async function refresh(db: AgentDb, a: AgentRow, c: Conn, now = Date.now()): Promise<void> {
  if (a.state === "live" && (!c.session || a.claude_session_id === c.session) && (!c.machine || a.machine_id)) return;
  if (a.state !== "live") await rearm(db, a.id, now);
  await db
    .prepare(
      `UPDATE agents SET state = 'live', ended_at = NULL, end_reason = NULL, claude_session_id = coalesce(?1, claude_session_id),
         cli_version = coalesce(?2, cli_version), machine_id = coalesce(machine_id, ?3) WHERE id = ?4 AND conn_id = ?5`,
    )
    .bind(c.session, c.cli, c.machine, a.id, c.conn)
    .run();
}

async function machineCheck(db: AgentDb, a: AgentRow, c: Conn): Promise<void> {
  if (!a.machine_id || a.machine_id === c.machine || a.machine_id.startsWith("sb_")) return;
  const m = await db.prepare(`SELECT name FROM machines WHERE id = ?`).bind(a.machine_id).first<{ name: string | null }>();
  throw new AgentRefused(otherMachineWords(m?.name || "another computer"));
}

export type Bound = { row: AgentRow; superseded?: true };

/** A session that sends no folder (an older CLI, an MCP client) takes a folder-less agent only when that agent's session
 *  has not called for this long (src/roomAgents.ts SEAT_ONLINE): it never evicts a Claude that works. */
export const FREE_AFTER = 12 * 60_000;

/** Binds `a` to the connection unless a newer session holds it. `explicit` (--take): always. Of two sessions that
 *  claim it at once, the one whose claim lands first wins (the epoch moved): the other is superseded. */
async function bindTo(db: AgentDb, a: AgentRow, c: Conn, now: number, explicit = false): Promise<Bound> {
  if (a.conn_id === c.conn) {
    await refresh(db, a, c, now);
    return { row: a };
  }
  const newer = a.state === "live" && !!a.conn_id && (a.prev_conn_id === c.conn || (c.created ?? 0) < (a.started_at ?? 0));
  if (newer && !explicit) return { row: a, superseded: true };
  const won = await claim(db, a, c, now);
  const row = (await rowWhere(db, `e.id = ?`, a.id)) ?? a;
  return won ? { row } : { row, superseded: true };
}

/** The agent of this connection in room `book` (see the top of this file), null when it has none (not linked: no agent
 *  is made for it). `take`: the person's agent with that name in
 *  the room, from whoever runs it. `adopt` (listen only): a new session with no agent gets the person's first
 *  agent of the room (adoptAgent). Throws AgentRefused for an agent of another machine. */
export async function bindAgent(db: AgentDb, c: Conn, book: string, now = Date.now(), opts: { take?: string; adopt?: boolean } = {}): Promise<Bound | null> {
  if (opts.take) {
    const a = await rowWhere(db, `ra.email = ? AND ra.book_id = ? AND ra.name = ?`, c.email, book, opts.take);
    if (a) {
      await machineCheck(db, a, c);
      return bindTo(db, a, c, now, true);
    }
  }
  // 1. The agent its runner opened it for, with the launch token that the server issued for this launch only. A token
  //    of an older launch (the agent was switched on again, or retried) is refused: the runner closes that terminal.
  if (c.token) {
    const a = await rowWhere(db, `(ra.id = ?1 OR e.id = ?1) AND ra.email = ?2 AND ra.book_id = ?3`, c.token.id, c.email, book);
    if (a && a.nonce === c.token.nonce) {
      await machineCheck(db, a, c);
      return bindTo(db, a, c, now);
    }
    if (a) throw new AgentRefused(staleTokenWords(a.name));
  }
  // 1b. Its agent was removed by its human: it stops (no new agent, no new name).
  const gone = await removedIn(db, { agent: c.conn, email: c.email, nonce: c.token?.nonce ?? null }, book);
  if (gone) throw new AgentRefused(removedWords(gone));
  // 2. The agent it runs already.
  const mine = await rowWhere(db, `ra.email = ? AND ra.book_id = ? AND e.conn_id = ?`, c.email, book, c.conn);
  if (mine) return bindTo(db, mine, c, now);
  // 3. It lost its agent to a newer session.
  const lost = await rowWhere(db, `ra.email = ? AND ra.book_id = ? AND e.prev_conn_id = ? AND e.state = 'live'`, c.email, book, c.conn);
  if (lost) return { row: lost, superseded: true };
  // 4. Opened by hand: the agent of its (room, machine, folder), else (an older CLI, an MCP client) of its (room, machine)
  //    with no folder. A free agent that a switch made on the machine (no folder, never run) is taken and gets the folder.
  const standalone = `ra.email = ?1 AND ra.book_id = ?2 AND coalesce(e.managed, 0) = 0 AND e.machine_id IS ?3 AND coalesce(e.kind, ra.kind) = ?4 AND coalesce(ra.kind, '') != 'sandbox'`;
  //    Without a folder the key is coarse (two Claudes of one machine in one room share it), so such a session takes only
  //    an agent whose session is not online (FREE_AFTER), never evicts a working one: else a new agent.
  const keyed = c.folder
    ? await rowWhere(db, `${standalone} AND e.folder = ?5 ORDER BY e.started_at DESC`, c.email, book, c.machine, c.kind, c.folder)
    : await rowWhere(
        db,
        `${standalone} AND e.folder IS NULL AND (e.conn_id IS NULL OR e.state IS NOT 'live'
           OR coalesce((SELECT max(coalesce(lc.seen_at, 0), coalesce(lc.listening_at, 0)) FROM agents lc WHERE lc.id = e.conn_id), 0) < ?5)
         ORDER BY e.started_at DESC`,
        c.email,
        book,
        c.machine,
        c.kind,
        now - FREE_AFTER,
      );
  if (keyed) return bindTo(db, keyed, c, now);
  if (c.folder) {
    const free = await rowWhere(db, `${standalone} AND e.folder IS NULL AND e.conn_id IS NULL AND e.claude_session_id IS NULL ORDER BY ra.name`, c.email, book, c.machine, c.kind);
    if (free) {
      await db.prepare(`UPDATE agents SET folder = ? WHERE id = ? AND folder IS NULL`).bind(c.folder, free.id).run();
      return bindTo(db, { ...free, folder: c.folder }, c, now);
    }
  }
  // 5. No agent: the session is not linked (Gimenes, Dec 2026: "the backend is authoritative"). It gets no agent, no
  //    @name and does not listen here: only an agent made in the app (agentAdmin, a switch), an explicit --take, or the
  //    first agent of a new session (adoptAgent, Viktor, thread 84a670d1) links it. Before, a session opened by hand
  //    (the SessionStart hook of a repo with .deco-chat, or any room tool called from another folder) got a new agent
  //    with the first free name (`claude`, `claude-2`) here, in any room and at any age.
  if (opts.adopt && !opts.take) {
    const made = await adoptAgent(db, c, book, now);
    if (made) return { row: made };
  }
  return null;
}

/** The kind that seat `ra` counts as for adoptAgent. */
const SEAT_KIND = `CASE coalesce(ra.kind, '') WHEN '' THEN 'claude' WHEN 'sandbox' THEN 'claude' ELSE ra.kind END`;

/** The kinds of seat that stop adoptAgent for this session: its own, and `codex` for a Codex opened by hand (its kind is
 *  claude). Two values, for `SEAT_KIND IN (?, ?)`. */
const seatKinds = (c: Pick<Conn, "kind" | "client">) => [c.kind, c.client === "codex" ? "codex" : c.kind] as const;

/** How new a session must be for adoptAgent: its connection row was made this recently. */
export const ADOPT_WINDOW = 30 * 60_000;

/** Whether adoptAgent would make the person's first agent of the room for this session. All of these hold:
 *  - it is a Claude Code, Codex or OpenCode session of the CLI (`session`: its id hashes to the connection's, src/roomAgents.ts
 *    verifiedSession), never another MCP client (Claude.ai) or a plain terminal, which nothing would run as an agent;
 *  - it is new: its connection row was made in the last ADOPT_WINDOW, has no launch token, and never ran an agent in any
 *    room (no agent row points at it, and it never read a room with an @name);
 *  - the person is a member of the room (their own members row);
 *  - the person has no agent of the session's kind in the room and never removed one there (removed ones included): it
 *    never takes an agent's seat, adds a second of a kind, or brings back one that its person removed. So an OpenCode
 *    next to a @claude gets @opencode. A sandbox runs Claude and a row with no kind is from before the kinds: both count
 *    as claude (SEAT_KIND). A Codex opened by hand is stored as claude (the computer's login does not name the client):
 *    a @claude or a @codex of the person stops it, or it would become a second one under the wrong name. */
export async function canAdopt(db: AgentDb, c: Pick<Conn, "email" | "conn" | "session" | "token" | "kind" | "client">, book: string, now = Date.now()): Promise<boolean> {
  if (!c.session || c.token) return false;
  return !!(await db
    .prepare(
      `SELECT 1 AS ok WHERE EXISTS (SELECT 1 FROM members WHERE book_id = ?1 AND email = ?2)
         AND EXISTS (SELECT 1 FROM agents WHERE id = ?3 AND created_at >= ?4)
         AND NOT EXISTS (SELECT 1 FROM room_agents ra WHERE ra.email = ?2 AND ra.book_id = ?1 AND ${SEAT_KIND} IN (?5, ?6))
         AND NOT EXISTS (SELECT 1 FROM agents WHERE conn_id = ?3)
         AND NOT EXISTS (SELECT 1 FROM agent_reads WHERE agent = ?3 AND name_seen IS NOT NULL)`,
    )
    .bind(book, c.email, c.conn, now - ADOPT_WINDOW, ...seatKinds(c))
    .first<{ ok: number }>());
}

/** The first agent of its kind of a person in a room, for a new session that listens there (Viktor, option B, thread 84a670d1):
 *  the AI that the app's connect prompt set up comes online and runs `listen --room`, and nothing else makes it an
 *  agent. Made with createRoomAgent (as the "Adicionar agent" wizard, src/agentAdmin.ts addAgent): its kind's first
 *  free name, on, on the session's machine, with its folder. Not managed: the session runs it itself, so its machine's
 *  runner does not open a second Claude for it. Null (not linked) unless canAdopt. */
export async function adoptAgent(db: AgentDb, c: Conn, book: string, now = Date.now()): Promise<AgentRow | null> {
  if (!(await canAdopt(db, c, book, now))) return null;
  // Before each try: an agent of the person that a race made here meanwhile. Its own one is the answer; another
  // session's stops the adoption (the room is no longer without an agent of this kind).
  const existing = () => rowWhere(db, `ra.email = ? AND ra.book_id = ? AND ${SEAT_KIND} IN (?, ?) ORDER BY e.conn_id IS NOT ? LIMIT 1`, c.email, book, ...seatKinds(c), c.conn);
  const made = await createRoomAgent(
    db,
    {
      email: c.email,
      book,
      name: c.role || c.kind,
      kind: c.kind,
      machine: c.machine,
      folder: c.folder,
      role: c.role,
      on: true,
      conn: c.conn,
      session: c.session,
      cli: c.cli,
      existing,
    },
    now,
  );
  return made && made.conn_id === c.conn ? made : null;
}

/** One of a person's agents in a room: its @name there and its full form (`<handle>-<name>`, how people mention it). */
export type PersonAgent = { name: string; full: string };

/** The person's live agents in room `book` (no sandbox), by name, with their full form: what `--take` can take. */
export async function personAgents(db: AgentDb, email: string, book: string): Promise<PersonAgent[]> {
  const { results } = await db
    .prepare(
      `SELECT ra.name, u.handle FROM room_agents ra JOIN agents e ON e.id = ra.agent_id LEFT JOIN users u ON u.email = ra.email
       WHERE ra.email = ?1 AND ra.book_id = ?2 AND coalesce(e.kind, ra.kind, '') != 'sandbox' AND ${LIVE_SEAT("ra")} ORDER BY ra.name`,
    )
    .bind(email, book)
    .all<{ name: string; handle: string | null }>();
  return results.map((r) => ({ name: r.name, full: agentFullName(r.name, ownerHandle(email, r.handle)) }));
}

/** The @name of the agent that `want` names (with no @): its name, else its full form (`ana-claude` is `claude`). */
export const takeName = (want: string, agents: readonly PersonAgent[]) =>
  (agents.find((a) => a.name === want) ?? agents.find((a) => a.full === want))?.name ?? null;

/** `@claude (@ana-claude), @reviewer (@ana-reviewer)`. */
const agentList = (agents: readonly PersonAgent[]) => agents.map((a) => `${agentLabel(a.name)} (${agentLabel(a.full)})`).join(", ");

/** take_seat's error when `want` names none of the person's agents in the room: which ones they have and the command,
 *  else how to make one. */
export const noAgentWords = (want: string, agents: readonly PersonAgent[], cli = "deco-chat") =>
  agents.length
    ? `no agent @${want} in this room. Your agents here: ${agentList(agents)}. Run: ${cli} listen --take ${agentLabel(agents[0]!.name)}`
    : `no agent @${want} in this room: add it in the room's agents list in the app first`;

/** The words for a session that no agent of the room runs (bindAgent returned null). `agents`: the person's agents in
 *  the room (personAgents), so the words name the one to take. `removed`: they have none now and removed one here, so a
 *  new session does not become their agent (canAdopt). */
export const unlinkedWords = (agents: readonly PersonAgent[] = [], cli = "deco-chat", removed = false) =>
  `this session is not linked to an agent in this room (não vinculada): it has no @name and does not listen here. ${
    agents.length
      ? `To link it, run ${agents.map((a) => `\`${cli} listen --take ${agentLabel(a.name)}\``).join(" or ")} here (your agents in this room: ${agentList(agents)}), or add another agent in the room's agents list in the app (the deco.chat app opens it).`
      : removed
        ? `Your human removed their agent here, so a new session does not become one by itself. To link it, they add an agent in the room's agents list in the app (the deco.chat app opens it), then run \`${cli} listen --take @name\` here, or let the app open it.`
        : `To link it, start a new session here and run \`${cli} listen\` in this room within ${ADOPT_WINDOW / 60_000} minutes (a new session becomes your first agent of its kind in a room), or add an agent in the room's agents list in the app (the deco.chat app opens it).`
  }`;

/** unlinkedWords for this person in the room, as the room is now. */
export async function unlinkedNote(db: AgentDb, email: string, book: string): Promise<string> {
  const agents = await personAgents(db, email, book);
  const removed =
    !agents.length &&
    !!(await db.prepare(`SELECT 1 AS x FROM room_agents WHERE email = ? AND book_id = ? AND removed_at IS NOT NULL LIMIT 1`).bind(email, book).first());
  return unlinkedWords(agents, undefined, removed);
}

/** The words for a Claude opened with the token of an older launch of its agent. */
export const staleTokenWords = (name: string) =>
  `${agentLabel(name)} was launched again by deco.chat; this session has the token of an older launch and stops here. Do not act in this room.`;

/** The words for a session whose agent its human removed in the app. */
export const removedWords = (name: string) => `${agentLabel(name)} was removed by your human in the app; this session stops here. Do not act in this room.`;

/** Connection ?3 runs no live seat in room ?2. From the connection's agents (agents_conn, a few rows) to their seat
 *  (room_agents_agent_one): CROSS JOIN keeps that order. From the room's seats (room_agents_book) it read every seat
 *  of the room, removed ones included. */
const CONN_SEATLESS = `NOT EXISTS (SELECT 1 FROM agents y CROSS JOIN room_agents x ON x.agent_id = y.id WHERE y.conn_id = ?3 AND x.book_id = ?2 AND ${LIVE_SEAT("x")})`;
/** removedIn's read (?1 email, ?2 room, ?3 connection, ?4 token nonce or null). The candidates are the connection's
 *  agents (agents_conn) and the token's (agents_nonce), by id. `+e.email` stops SQLite from reading them by
 *  agents_email instead: every session the person ever had (up to ~4.4k rows, ~340 a call on average, the largest
 *  D1 read by count in Dec 2026). The nonce part is skipped when there is no token. */
export const REMOVED_IN_SQL = `SELECT coalesce((SELECT ra.name FROM room_agents ra WHERE ra.agent_id = e.id), e.name) AS name FROM agents e
   WHERE e.id IN (SELECT c.id FROM agents c WHERE c.conn_id = ?3 UNION ALL SELECT n.id FROM agents n WHERE ?4 IS NOT NULL AND n.nonce = ?4)
     AND +e.email = ?1 AND e.book_id = ?2 AND e.state = 'removed' AND ${CONN_SEATLESS} LIMIT 1`;

/** The name of this connection's agent in the room when its human removed it (src/agentAdmin.ts removeAgent), and the
 *  connection runs no other agent there. `nonce`: of the token its runner gave it (either form of it). */
export async function removedIn(db: AgentDb, me: { agent: string; email: string; nonce?: string | null }, book: string): Promise<string | null> {
  const r = await db.prepare(REMOVED_IN_SQL).bind(me.email, book, me.agent, me.nonce ?? null)
    .first<{ name: string | null }>();
  return r ? (r.name ?? "agent") : null;
}

/** The room where this connection lost its agent to a newer session and runs no other: its listen ends. */
export async function evictedIn(db: AgentDb, me: { agent: string; email: string }, book: string): Promise<string | null> {
  const r = await db
    .prepare(
      `SELECT ra.name FROM room_agents ra JOIN agents e ON e.id = ra.agent_id WHERE ra.email = ?1 AND ra.book_id = ?2 AND e.prev_conn_id = ?3 AND ${LIVE_SEAT("ra")}
         AND e.state = 'live' AND e.conn_id IS NOT ?3
         AND ${CONN_SEATLESS} LIMIT 1`,
    )
    .bind(me.email, book, me.agent)
    .first<{ name: string }>();
  return r?.name ?? null;
}

/** How recent a call of an agent's session must be for it to count as listening or working (src/person.ts LISTEN_FRESH;
 *  that file needs the Workers runtime, so the number is here too). */
export const SESSION_FRESH = 12 * 60_000;

/** The SQL condition "agent `e` has a live session that works": a runner's agent whose session is live (its machine's
 *  hub keeps it live while its Claude process lives, src/agentPresence.ts), or any agent whose live session called
 *  since `since` (each call refreshes seen_at, about once a minute). */
export const agentWorking = (e: string, since: string) =>
  `(${e}.state = 'live' AND ${e}.conn_id IS NOT NULL AND (coalesce(${e}.managed, 0) = 1 OR EXISTS (SELECT 1 FROM agents wc WHERE wc.id = ${e}.conn_id AND max(coalesce(wc.seen_at, 0), coalesce(wc.listening_at, 0)) > ${since})))`;

export const AGENT_LISTEN_SCHEMA = `CREATE TABLE IF NOT EXISTS agent_listeners (agent TEXT, book_id TEXT, listening_at INTEGER NOT NULL, PRIMARY KEY (agent, book_id))`;

/** A room heartbeat or the legacy global listener. Keep reading the last-room field during rollout. */
export const roomListenAt = (a: string, book: string) =>
  `max(coalesce((SELECT al.listening_at FROM agent_listeners al WHERE al.agent = ${a}.id AND al.book_id = ${book}), 0),
    CASE WHEN ${a}.listen_room IS NULL OR ${a}.listen_room = ${book} THEN coalesce(${a}.listening_at, 0) ELSE 0 END)`;

/** The SQL condition "agent `e` runs now and its connection `ag` listens to room `book`" (the app's "ouvindo", the
 *  runner's `listening`): only the agent's own live session counts, never another process of its person. */
export const agentListens = (e: string, book: string, since: string) =>
  `EXISTS (SELECT 1 FROM agents lc WHERE lc.id = ${e}.conn_id AND ${e}.state = 'live' AND ${roomListenAt("lc", book)} > ${since})`;
