// Room agents (msg 7268, PR 1 of 5: shadow mode). One row = one agent of a person in a room: where it runs (machine,
// session, agent id), its @name there, its kind, role and agent (persona), its delivery switch (on_), and its claim
// (epoch, lease_at, bound_at). Later PRs make this table the only source of names, Primary and delivery; it replaces
// persona_rooms, machine_rooms, agent_rooms.delivery/.name and members.claude_on.
//
// Shadow mode: selfIn (src/agentNames.ts) still decides the name and the Primary as before, then writes the row with
// the claim below. Nothing reads this table yet, so a person sees no change.
//
// The claim: a seat is (email, room, name), unique. An agent takes the seat it wants with one UPDATE that succeeds only
// when the seat is free, stale (lease older than SEAT_LEASE) or already its own; `changes = 1` = it won. A new seat is
// an INSERT … ON CONFLICT DO NOTHING. Two agents that want the same seat at the same time: one wins, the other gets the
// next free name (claude-2). One session is one row per room ((book_id, session_id) and (book_id, agent_id) unique).

import { NAME_KEEP, freeName } from "../shared/agentNames";
import { DELIVERS, deliveryJoins } from "./delivery";

export const ROOM_AGENTS_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS room_agents (id TEXT PRIMARY KEY, email TEXT NOT NULL, book_id TEXT NOT NULL, machine_id TEXT, session_id TEXT, agent_id TEXT, name TEXT NOT NULL, kind TEXT, role TEXT, persona_id TEXT, on_ INTEGER NOT NULL DEFAULT 0, epoch INTEGER NOT NULL DEFAULT 0, lease_at INTEGER, bound_at INTEGER)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS room_agents_session ON room_agents (book_id, session_id) WHERE session_id IS NOT NULL`,
  `CREATE UNIQUE INDEX IF NOT EXISTS room_agents_agent ON room_agents (book_id, agent_id) WHERE agent_id IS NOT NULL`,
  `CREATE UNIQUE INDEX IF NOT EXISTS room_agents_name ON room_agents (email, book_id, name)`,
  `CREATE INDEX IF NOT EXISTS room_agents_machine ON room_agents (machine_id)`,
];

/** A seat held by an agent that has not called for this long can be taken. The same as a kept name today (NAME_KEEP),
 *  so the claim agrees with the names that selfIn gives. */
export const SEAT_LEASE = NAME_KEEP;

/** A UUID v4 in SQL (the backfill makes rows in bulk). */
const UUID_SQL = `lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))`;

/** The one-time backfill (schema_v k = ROOM_AGENTS_BACKFILL_KEY, src/index.ts). Each step skips a row that exists, so
 *  it can run again with no change:
 *  1. Each agent with a name in a room (agent_rooms.name) that called within NAME_KEEP, in a room of its person: its
 *     seat, with its machine, agent and kind, and its switch today (DELIVERS: persona_rooms, then agent_rooms.delivery,
 *     then machine_rooms; members.claude_on is already in those rows, see CLAUDE_SWITCH and AGENTS_DEFAULT_OFF). Two
 *     agents with one name: an agent's process first, then the newest call keeps it; the other gets a seat at its next
 *     call.
 *  2. Each agent (agent_personas) with a switch in a room (persona_rooms) and no seat there yet: its seat with no
 *     process (agent_id NULL), and that switch.
 *  Binds: ?1 = the oldest call that keeps a name. */
export const ROOM_AGENTS_BACKFILL_KEY = "room_agents_backfill";
export const ROOM_AGENTS_BACKFILL = [
  `INSERT INTO room_agents (id, email, book_id, machine_id, session_id, agent_id, name, kind, role, persona_id, on_, epoch, lease_at, bound_at)
   SELECT ${UUID_SQL}, ag.email, ar.book_id, ag.machine_id, NULL, ag.id, ar.name,
     coalesce(p.kind, CASE WHEN ag.client LIKE '%codex%' THEN 'codex' ELSE 'claude' END), ag.role, p.id, ${DELIVERS}, 0,
     coalesce(ag.seen_at, ag.listening_at), coalesce(ag.seen_at, ag.listening_at)
   FROM agent_rooms ar JOIN agents ag ON ag.id = ar.agent JOIN members m ON m.email = ag.email AND m.book_id = ar.book_id
   ${deliveryJoins("ar.book_id")}
   WHERE ar.name IS NOT NULL AND coalesce(ag.seen_at, ag.listening_at, 0) > ?1
   ORDER BY p.id IS NULL, coalesce(ag.seen_at, ag.listening_at, 0) DESC
   ON CONFLICT DO NOTHING`,
  `INSERT INTO room_agents (id, email, book_id, machine_id, session_id, agent_id, name, kind, role, persona_id, on_, epoch, lease_at, bound_at)
   SELECT ${UUID_SQL}, p.email, pr.book_id, p.machine_id, NULL, NULL, p.name, p.kind, NULL, p.id, coalesce(pr.on_, 0), 0, NULL, NULL
   FROM persona_rooms pr JOIN agent_personas p ON p.id = pr.persona_id JOIN members m ON m.email = p.email AND m.book_id = pr.book_id
   WHERE NOT EXISTS (SELECT 1 FROM room_agents x WHERE x.book_id = pr.book_id AND x.persona_id = p.id)
   ON CONFLICT DO NOTHING`,
];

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
const REFRESH = `machine_id = ?9, kind = ?10, role = ?11, persona_id = ?6, on_ = ?12, lease_at = ?7`;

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
 *  or a new one with the next free name. */
export async function claimSeat(db: D1Database, c: SeatClaim, now = Date.now()): Promise<{ name: string; won: boolean }> {
  const all = binds(c, now);
  const done = await db.batch(CLAIM.map((q) => bind(db, q, all)));
  if (changes(done[2]) === 1) return { name: c.name, won: true };
  if (changes(await bind(db, RENAME, all).run().catch(() => null)) === 1) return { name: c.name, won: true };
  if (changes(await bind(db, INSERT, all).run()) === 1) return { name: c.name, won: true };
  const kept = await bind(db, KEEP, all).first<{ name: string }>();
  if (kept) return { name: kept.name, won: false };
  // A new seat with the next free name: claude-2 for claude, boss-2 for boss.
  const base = c.name.replace(/-\d+$/, "");
  for (let i = 0; i < 8; i++) {
    const taken = (await db.prepare(`SELECT name FROM room_agents WHERE email = ? AND book_id = ?`).bind(c.email, c.book).all<{ name: string }>()).results.map((r) => r.name);
    const name = freeName(base, taken);
    const next = binds({ ...c, name }, now);
    if (changes(await bind(db, INSERT, next).run()) === 1) return { name, won: false };
  }
  throw new Error("room_agents: no free seat");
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
