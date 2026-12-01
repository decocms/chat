// Room agents (msg 7268). One row = one agent of a person in a room: where it runs (machine, session, agent id), its
// @name there, its kind, role and agent (persona), its delivery switch (on_), and its claim (epoch, lease_at, bound_at,
// seat_nonce, prev_agent_id). Its id is the key; the name is only a label for the app and the @mention.
//
// PR 5: this table is the only source of truth for a person's agents in a room. Delivery (src/delivery.ts seatOn),
// the names, the router's address and every view of the app (GET /api/books/:id/agents) read it, and every switch of
// the app writes on_ here (src/seatSwitch.ts). persona_rooms, machine_rooms, agent_rooms.delivery/.name and
// members.claude_on are no longer read or written (their data stays until a person confirms the drop).
//
// PR 2: the row is the agent's name. selfIn (src/agentNames.ts) reads the agent's row (its seat) and gives that name;
// a new session gets a free name with the claim below.
//
// PR 3: there is no Primary. Each message goes to the seats of its address (src/router-rule.ts address, seatsOf
// below): the @name, the agent it replies to, the thread's owner, else every live seat of the person.
//
// PR 4: when the address is every live seat (ambiguous), the first `ack doing` claims the message (claims, in the
// room's DO, src/book.ts agentAckClaim): the other seats get claimed: false and stand down.
//
// The claim: a seat is (email, room, name), unique. An agent takes the seat it wants with one UPDATE that succeeds only
// when the seat is free, stale (lease older than SEAT_LEASE) or already its own; `changes = 1` = it won. A new seat is
// an INSERT … ON CONFLICT DO NOTHING. Two agents that want the same seat at the same time: one wins, the other gets the
// next free name (claude-2). One session is one row per room ((book_id, session_id) and (book_id, agent_id) unique).
// One agent (persona) is one row per room ((book_id, persona_id) unique, room_agents_persona): a second process of
// the agent takes that seat when it is free or stale, else it gets the agent's name and no seat (claimSeat).
//
// The seat survives a new session: the runner gives each Claude it opens DECO_CHAT_SEAT=<row id>:<nonce> (sent as
// x-deco-chat-seat). /clear keeps the process and its env, so the new session presents the seat and binds the same row
// (same name, epoch + 1). `--take @name` (take_seat) does the same by name. The session that lost the row is
// prev_agent_id: its next call says `evicted` and its listen ends. The runner asks the server for the seat's session
// (claude_rooms, runnerSeats) and reopens it with --resume, so it no longer looks for a pid.

import { NAME_KEEP, freeName } from "../shared/agentNames";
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

/** A seat held by an agent that has not called for this long can be taken. The same as a kept name today (NAME_KEEP),
 *  so the claim agrees with the names that selfIn gives. */
export const SEAT_LEASE = NAME_KEEP;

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

/** What an agent claims: its seat `name` in room `book`, and what the row says about it. */
export type SeatClaim = {
  email: string;
  book: string;
  name: string;
  agent: string;
  /** The raw Claude Code / Codex session id (x-deco-chat-session), when the CLI sent one. */
  session: string | null;
  persona: string | null;
  machine: string | null;
  kind: string;
  role: string | null;
  on: number;
};

/** Binds: ?1 email, ?2 room, ?3 name, ?4 agent, ?5 session, ?6 persona, ?7 now, ?8 oldest live lease, ?9 machine,
 *  ?10 kind, ?11 role, ?12 on, ?13 a new id. A statement gets the binds up to the highest one that it uses. */
const binds = (c: SeatClaim, now: number) => [c.email, c.book, c.name, c.agent, c.session, c.persona, now, now - SEAT_LEASE, c.machine, c.kind, c.role, c.on, crypto.randomUUID()];
const bind = (db: D1Database, sql: string, all: unknown[]) =>
  db.prepare(sql).bind(...all.slice(0, Math.max(0, ...[...sql.matchAll(/\?(\d+)/g)].map((m) => Number(m[1])))));

/** Rows of this agent: its agent id, or its session. */
const MINE = `(agent_id IS ?4 OR (?5 IS NOT NULL AND session_id = ?5))`;
/** Seat `x` can be taken by this agent: it is its own, it has no process or its lease is old; and an agent's seat
 *  (persona_id) only by a process of that agent. */
const claimable = (x: string) =>
  `(${x}agent_id IS ?4 OR (?5 IS NOT NULL AND ${x}session_id = ?5) OR ${x}agent_id IS NULL OR coalesce(${x}lease_at, 0) < ?8)
   AND (${x}persona_id IS NULL OR ${x}persona_id IS ?6)`;
const SEAT_FREE = `EXISTS (SELECT 1 FROM room_agents x WHERE x.email = ?1 AND x.book_id = ?2 AND x.name = ?3 AND ${claimable("x.")})`;
/** A claim does not change the seat's switch (on_): the seat is the key, and its switch is the person's choice. ?12
 *  (on) is only the switch of a new seat. */
const REFRESH = `machine_id = ?9, kind = ?10, role = ?11, persona_id = ?6, lease_at = ?7`;

/** When the wanted seat can be taken, this agent's other rows in the room go (a row of an agent stays, without its
 *  process), so the claim does not break the one-row-per-session rule. Then the claim itself. */
const CLAIM = [
  `DELETE FROM room_agents WHERE email = ?1 AND book_id = ?2 AND name != ?3 AND persona_id IS NULL AND ${MINE} AND ${SEAT_FREE}`,
  `UPDATE room_agents SET agent_id = NULL, session_id = NULL, lease_at = NULL
   WHERE email = ?1 AND book_id = ?2 AND name != ?3 AND persona_id IS NOT NULL AND ${MINE} AND ${SEAT_FREE}`,
  `UPDATE room_agents SET epoch = epoch + (agent_id IS NOT ?4), bound_at = CASE WHEN agent_id IS ?4 THEN bound_at ELSE ?7 END,
     session_id = CASE WHEN agent_id IS ?4 THEN coalesce(?5, session_id) ELSE ?5 END, agent_id = ?4, ${REFRESH}
   WHERE email = ?1 AND book_id = ?2 AND name = ?3 AND ${claimable("")}`,
];
/** The seat does not exist: this agent's row (if any) takes the name. */
const RENAME = `UPDATE room_agents SET name = ?3, agent_id = ?4, session_id = coalesce(?5, session_id), ${REFRESH}
  WHERE id = (SELECT id FROM room_agents WHERE email = ?1 AND book_id = ?2 AND ${MINE} ORDER BY session_id IS ?5 DESC LIMIT 1)
    AND NOT EXISTS (SELECT 1 FROM room_agents x WHERE x.email = ?1 AND x.book_id = ?2 AND x.name = ?3)`;
/** The seat does not exist and this agent has no row: a new one. Any unique conflict (the name, the session, the
 *  agent) = no row. */
const INSERT = `INSERT INTO room_agents (id, email, book_id, machine_id, session_id, agent_id, name, kind, role, persona_id, on_, epoch, lease_at, bound_at)
  SELECT ?13, ?1, ?2, ?9, ?5, ?4, ?3, ?10, ?11, ?6, ?12, 0, ?7, ?7
  WHERE NOT EXISTS (SELECT 1 FROM room_agents WHERE email = ?1 AND book_id = ?2 AND ${MINE})
  ON CONFLICT DO NOTHING`;
/** The seat is someone else's: this agent keeps the row that it has, with its lease renewed. */
const KEEP = `UPDATE room_agents SET ${REFRESH}, session_id = coalesce(?5, session_id) WHERE email = ?1 AND book_id = ?2 AND ${MINE} RETURNING name`;

const changes = (r: unknown) => (r as { meta?: { changes?: number } } | undefined)?.meta?.changes ?? 0;

/** Claims seat `c.name` for the agent. `won`: it holds that seat now. Else it has another seat: the row that it had,
 *  or a new one with the next free name (never one of `avoid`: the names of the person's other agents). */
export async function claimSeat(db: D1Database, c: SeatClaim, now = Date.now(), avoid: string[] = []): Promise<{ name: string; won: boolean }> {
  const all = binds(c, now);
  // A process of an agent (persona) whose agent has a seat in the room: only that seat, never a second one
  // (room_agents_persona). It takes it when it is its own, has no process or its lease is old (the session that held
  // it is evicted, as with --take); while another process of the agent holds it live, it gets no seat (only --take or
  // its runner's DECO_CHAT_SEAT move a live seat, #686).
  const held = c.persona ? await personaSeat(db, c, all) : null;
  if (held) return held;
  const done = await db.batch(CLAIM.map((q) => bind(db, q, all))).catch((e) => {
    if (c.persona) return null; // Another process of the agent made its seat meanwhile (room_agents_persona).
    throw e;
  });
  if (!done) return (await personaSeat(db, c, all)) ?? { name: c.name, won: false };
  if (changes(done[2]) === 1) return { name: c.name, won: true };
  if (changes(await bind(db, RENAME, all).run().catch(() => null)) === 1) return { name: c.name, won: true };
  if (changes(await bind(db, INSERT, all).run()) === 1) return { name: c.name, won: true };
  const kept = await bind(db, KEEP, all)
    .first<{ name: string }>()
    .catch(() => null);
  if (kept) return { name: kept.name, won: false };
  if (c.persona) {
    const now2 = await personaSeat(db, c, all);
    if (now2) return now2;
  }
  // A new seat with the next free name: claude-2 for claude, boss-2 for boss.
  const base = c.name.replace(/-\d+$/, "");
  for (let i = 0; i < 8; i++) {
    const taken = (await db.prepare(`SELECT name FROM room_agents WHERE email = ? AND book_id = ?`).bind(c.email, c.book).all<{ name: string }>()).results.map((r) => r.name);
    const name = freeName(base, [...taken, ...avoid]);
    const next = binds({ ...c, name }, now);
    if (changes(await bind(db, INSERT, next).run()) === 1) return { name, won: false };
    if (c.persona) {
      const raced = await personaSeat(db, c, all);
      if (raced) return raced;
    }
  }
  throw new Error("room_agents: no free seat");
}

/** The agent's (c.persona) seat in the room, for claimSeat: null when it has none. Its own seat, or one it could take
 *  (no process, old lease), is bound to this process and gets the name `c.name` when that is free; a seat that another
 *  process of the agent holds live is left as it is (won: false, the agent's name, no seat for this process). */
async function personaSeat(db: D1Database, c: SeatClaim, all: unknown[]): Promise<{ name: string; won: boolean } | null> {
  const row = await db
    .prepare(`SELECT id, name FROM room_agents WHERE book_id = ? AND email = ? AND persona_id = ?`)
    .bind(c.book, c.email, c.persona)
    .first<{ id: string; name: string }>();
  if (!row) return null;
  const done = await bindRow(db, [...all, row.id, null], `t.persona_id IS ?6 AND ${claimable("t.")}`);
  if (changes(done[2]) !== 1) return { name: row.name, won: false };
  if (c.name && c.name !== row.name) {
    const r = await db
      .prepare(`UPDATE room_agents SET name = ?1 WHERE id = ?2 AND NOT EXISTS (SELECT 1 FROM room_agents x WHERE x.email = ?3 AND x.book_id = ?4 AND x.name = ?1)`)
      .bind(c.name, row.id, c.email, c.book)
      .run();
    if (changes(r) === 1) return { name: c.name, won: true };
  }
  return { name: row.name, won: row.name === c.name };
}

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

// ---- PR 2: the seat is the name ----

/** The seat that a runner gives the agent it opens (DECO_CHAT_SEAT, sent as x-deco-chat-seat): `<row id>:<nonce>`. */
export const SEAT_HEADER = "x-deco-chat-seat";
export type Seat = { id: string; nonce: string };
export function seatOf(raw: string | null | undefined): Seat | null {
  const m = raw?.match(/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):([a-f0-9]{32})$/);
  return m ? { id: m[1], nonce: m[2] } : null;
}
const newNonce = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");

/** Bind row ?14 to this agent, in one D1 batch: first this agent's other rows in the room go (a row of an agent stays,
 *  without its process), then the row takes the agent's id and session. Another agent that held it becomes
 *  prev_agent_id (its next call says evicted) and epoch goes up. `cond`: what the row must also match (as `t.`), checked
 *  in every statement, so the batch does all or nothing. Binds as SeatClaim plus ?14 row id, ?15 nonce. */
function bindRow(db: D1Database, all: unknown[], cond: string) {
  const target = `EXISTS (SELECT 1 FROM room_agents t WHERE t.id = ?14 AND t.email = ?1 AND t.book_id = ?2 AND ${cond})`;
  return db.batch([
    bind(db, `DELETE FROM room_agents WHERE email = ?1 AND book_id = ?2 AND id != ?14 AND persona_id IS NULL AND ${MINE} AND ${target}`, all),
    bind(db, `UPDATE room_agents SET agent_id = NULL, session_id = NULL, lease_at = NULL
      WHERE email = ?1 AND book_id = ?2 AND id != ?14 AND persona_id IS NOT NULL AND ${MINE} AND ${target}`, all),
    bind(db, `UPDATE room_agents SET prev_agent_id = CASE WHEN agent_id IS ?4 OR agent_id IS NULL THEN prev_agent_id ELSE agent_id END,
        epoch = epoch + (agent_id IS NOT ?4), bound_at = CASE WHEN agent_id IS ?4 THEN bound_at ELSE ?7 END,
        session_id = CASE WHEN agent_id IS ?4 THEN coalesce(?5, session_id) ELSE ?5 END, agent_id = ?4,
        machine_id = coalesce(?9, machine_id), lease_at = ?7
      WHERE id = ?14 AND ${target}`, all),
  ]);
}
const rowBinds = (c: SeatClaim, now: number, id: string, nonce: string | null) => [...binds(c, now), id, nonce];

/** seat id → its room (a row never moves), and agent|seat → when this isolate last tried to bind it. */
const seatRoom = new Map<string, string>();
const seatTried = new Map<string, number>();

/** A session that presents its seat (x-deco-chat-seat) binds that row when the seat is in this room, the nonce is
 *  right and this session did not lose it to a newer one (prev_agent_id). Returns the row's agent (persona) when it
 *  bound it now, else null (already bound, another room, refused). */
export async function rebindSeat(db: D1Database, c: SeatClaim, seat: Seat, now = Date.now()): Promise<{ persona: string | null } | null> {
  const known = seatRoom.get(seat.id);
  if (known !== undefined && known !== c.book) return null;
  const key = `${c.agent}|${seat.id}|${c.session ?? ""}`;
  if (now - (seatTried.get(key) ?? 0) < 60_000) return null;
  if (seatTried.size > 20_000) seatTried.clear();
  seatTried.set(key, now);
  const row = await db
    .prepare(`SELECT book_id, persona_id, agent_id, session_id FROM room_agents WHERE id = ? AND email = ? AND seat_nonce = ?`)
    .bind(seat.id, c.email, seat.nonce)
    .first<{ book_id: string; persona_id: string | null; agent_id: string | null; session_id: string | null }>();
  if (seatRoom.size > 20_000) seatRoom.clear();
  seatRoom.set(seat.id, row?.book_id ?? "");
  if (!row || row.book_id !== c.book) return null;
  if (row.agent_id === c.agent && (!c.session || row.session_id === c.session)) return null;
  const done = await bindRow(db, rowBinds(c, now, seat.id, seat.nonce), `t.seat_nonce = ?15 AND (t.agent_id IS ?4 OR t.prev_agent_id IS NOT ?4)`);
  return changes(done[2]) === 1 ? { persona: row.persona_id } : null;
}

/** `--take @name` (take_seat): this agent takes its person's seat `c.name` in the room even while another session
 *  holds it. That session gets `evicted` at its next call. No such seat: a normal claim. */
export async function takeSeat(db: D1Database, c: SeatClaim, now = Date.now()): Promise<{ name: string; won: boolean; persona: string | null }> {
  const row = await db
    .prepare(`SELECT id, persona_id FROM room_agents WHERE email = ? AND book_id = ? AND name = ?`)
    .bind(c.email, c.book, c.name)
    .first<{ id: string; persona_id: string | null }>();
  if (!row) return { ...(await claimSeat(db, c, now)), persona: c.persona };
  const done = await bindRow(db, rowBinds(c, now, row.id, null), `t.name = ?3`);
  return changes(done[2]) === 1 ? { name: c.name, won: true, persona: row.persona_id } : { ...(await claimSeat(db, c, now)), persona: c.persona };
}

/** agent|room|name → when this isolate last tried to move the agent to the name it wants (a role or an agent's name
 *  that another live session holds): at most once a minute. */
const wantTried = new Map<string, number>();

/** This agent's seat in the room, as its name. Its row when it has one (renamed to `want`, its agent's name or role,
 *  when that changed and is free). None: `evicted` when another session took its row (prev_agent_id), else a new
 *  seat with `want` or the first free name of its kind, never one of `avoid` (the person's other agents' names). */
export async function seatName(
  db: D1Database,
  c: SeatClaim & { want: string | null; base: string; avoid: string[] },
  now = Date.now(),
): Promise<{ name: string; evicted: boolean }> {
  const all = binds(c, now);
  const mine = await bind(db, `SELECT id, name, persona_id, session_id, machine_id FROM room_agents WHERE email = ?1 AND book_id = ?2 AND ${MINE} ORDER BY session_id IS ?5 DESC LIMIT 1`, all).first<{
    id: string;
    name: string;
    persona_id: string | null;
    session_id: string | null;
    machine_id: string | null;
  }>();
  if (mine) {
    // A name that one of the person's agents took meanwhile (an agent made or renamed to it) is given again.
    const want = c.want ?? (!mine.persona_id && c.avoid.includes(mine.name) ? freeName(c.base, c.avoid) : null);
    const key = `${c.agent}|${c.book}|${want}`;
    if (want && mine.name !== want && now - (wantTried.get(key) ?? 0) > 60_000) {
      if (wantTried.size > 20_000) wantTried.clear();
      wantTried.set(key, now);
      // An agent's row keeps its id (the runner's seat): only its name changes, when the new one is free.
      if (mine.persona_id) {
        const r = await db
          .prepare(`UPDATE room_agents SET name = ?1 WHERE id = ?2 AND NOT EXISTS (SELECT 1 FROM room_agents x WHERE x.email = ?3 AND x.book_id = ?4 AND x.name = ?1)`)
          .bind(want, mine.id, c.email, c.book)
          .run();
        if (changes(r) === 1) return { name: want, evicted: false };
      } else return { name: (await claimSeat(db, { ...c, name: want }, now, c.avoid)).name, evicted: false };
    }
    if ((c.session && mine.session_id !== c.session) || (c.machine && mine.machine_id !== c.machine))
      await db
        .prepare(`UPDATE room_agents SET session_id = coalesce(?, session_id), machine_id = coalesce(?, machine_id), lease_at = ? WHERE id = ?`)
        .bind(c.session, c.machine, now, mine.id)
        .run()
        .catch((e) => console.error("room_agents refresh", String(e)));
    return { name: mine.name, evicted: false };
  }
  const lost = await db
    .prepare(`SELECT name FROM room_agents WHERE email = ? AND book_id = ? AND prev_agent_id = ? LIMIT 1`)
    .bind(c.email, c.book, c.agent)
    .first<{ name: string }>();
  if (lost) return { name: lost.name, evicted: true };
  // A session opened by hand on a computer whose switch made a free seat there (src/seatSwitch.ts machine, mine): it takes
  // that seat, with its switch, before a new name.
  const free =
    !c.want && c.machine
      ? await db
          .prepare(`SELECT name FROM room_agents WHERE email = ? AND book_id = ? AND machine_id = ? AND kind = ? AND agent_id IS NULL AND persona_id IS NULL ORDER BY name LIMIT 1`)
          .bind(c.email, c.book, c.machine, c.kind)
          .first<{ name: string }>()
      : null;
  return { name: (await claimSeat(db, { ...c, name: c.want ?? free?.name ?? freeName(c.base, c.avoid) }, now, c.avoid)).name, evicted: false };
}

/** The room where this agent lost its seat to another session (prev_agent_id) and holds no other: its listen ends. */
export async function evictedIn(db: D1Database, me: { agent: string; email: string }, book: string): Promise<string | null> {
  const r = await db
    .prepare(
      `SELECT name FROM room_agents WHERE email = ?1 AND book_id = ?2 AND prev_agent_id = ?3
         AND NOT EXISTS (SELECT 1 FROM room_agents x WHERE x.book_id = ?2 AND x.agent_id = ?3) LIMIT 1`,
    )
    .bind(me.email, book, me.agent)
    .first<{ name: string }>();
  return r?.name ?? null;
}

/** The seats of a runner's agent (claude_rooms): for each room, the row of that agent there, made when the room is on
 *  and it has none (its name, else the first free one), with a nonce. The runner opens its process with
 *  DECO_CHAT_SEAT=<id>:<nonce> and resumes `session`, the last session that held the seat. */
export async function runnerSeats(
  db: D1Database,
  email: string,
  machine: string,
  persona: { id: string; name: string; kind: string },
  rooms: { id: string; on: boolean }[],
): Promise<Map<string, { seat: string; session: string | null; name: string }>> {
  const read = async () =>
    (
      await db
        .prepare(`SELECT id, book_id, seat_nonce, session_id, name FROM room_agents WHERE email = ? AND persona_id = ? ORDER BY lease_at DESC`)
        .bind(email, persona.id)
        .all<{ id: string; book_id: string; seat_nonce: string | null; session_id: string | null; name: string }>()
    ).results;
  let rows = await read();
  const ins = `INSERT INTO room_agents (id, email, book_id, machine_id, name, kind, persona_id, on_, epoch, seat_nonce) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, ?) ON CONFLICT DO NOTHING`;
  const missing = () => rooms.filter((r) => r.on && !rows.some((x) => x.book_id === r.id)).slice(0, 50);
  for (let pass = 0; pass < 2 && missing().length; pass++) {
    const books = missing().map((r) => r.id);
    // The second pass: the agent's name is taken in the room (an older seat): the first free one of its name.
    const taken = pass
      ? (
          await db
            .prepare(`SELECT book_id, name FROM room_agents WHERE email = ? AND book_id IN (${books.map(() => "?").join(",")})`)
            .bind(email, ...books)
            .all<{ book_id: string; name: string }>()
        ).results
      : [];
    await db.batch(
      books.map((b) =>
        db
          .prepare(ins)
          .bind(crypto.randomUUID(), email, b, machine, pass ? freeName(persona.name, taken.filter((t) => t.book_id === b).map((t) => t.name)) : persona.name, persona.kind, persona.id, newNonce()),
      ),
    );
    rows = await read();
  }
  const noNonce = rows.filter((r) => !r.seat_nonce);
  if (noNonce.length) {
    await db.batch(noNonce.map((r) => db.prepare(`UPDATE room_agents SET seat_nonce = ? WHERE id = ? AND seat_nonce IS NULL`).bind(newNonce(), r.id)));
    rows = await read();
  }
  const out = new Map<string, { seat: string; session: string | null; name: string }>();
  for (const r of rows) if (r.seat_nonce && !out.has(r.book_id)) out.set(r.book_id, { seat: `${r.id}:${r.seat_nonce}`, session: r.session_id, name: r.name });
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
  const rows = (
    await db
      .prepare(
        `SELECT ra.id, ra.name, ra.role, ra.kind, ra.agent_id AS agent, ra.on_,
           (ag.id IS NOT NULL AND max(coalesce(ag.seen_at, 0), coalesce(ag.listening_at, 0)) > ?3 AND (ag.listen_room IS NULL OR ag.listen_room = ?2)) AS online,
           (ra.persona_id IS NOT NULL AND coalesce(mc.seen_at, 0) > ?4) AS resumes
         FROM room_agents ra LEFT JOIN agents ag ON ag.id = ra.agent_id LEFT JOIN machines mc ON mc.id = ra.machine_id
         WHERE ra.email = ?1 AND ra.book_id = ?2 AND coalesce(ra.kind, '') != 'sandbox' ORDER BY ra.name`,
      )
      .bind(email, book, now - SEAT_ONLINE, now - MACHINE_FRESH)
      .all<{ id: string; name: string; role: string | null; kind: string | null; agent: string | null; on_: number; online: number; resumes: number }>()
  ).results;
  return rows.map((r) => ({ id: r.id, name: r.name, role: r.role, kind: r.kind, agent: r.agent, on: !!r.on_, online: !!r.online, resumes: !!r.resumes }));
}
