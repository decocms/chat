// Delivery (Nov 2026; msg 7268 PR 5): whether an agent wakes for a room's messages. The only switch is the agent's seat
// in the room (room_agents.on_, src/roomAgents.ts): one row per agent of a person in a room, its id the key. Off = the
// agent is out of the room: listening skips the room for it, and the room tools refuse it there (offIn).
//
// A session with no seat in the room yet (it never read the room) gets the switch of the seat it will take: the switch
// of its machine there (a seat of an agent opened by hand first: a runner's Claude binds its own agent with its token
// before any switch is read, src/agent.ts), else (no machine: Claude.ai, an older CLI) a seat of the same kind with no
// machine. None = off, except a sandbox in its own room (on).
//
// No row = off (Gimenes, 29/11/2026): a new room, a room you join and a DM start with no agent on, and your human turns
// agents on per room in the web app (the agents list, "Ligar Claude", switch_claude).
//
// Before PR 5, four tables decided this (persona_rooms, machine_rooms, agent_rooms.delivery and members.claude_on).
// Nothing reads or writes them now, and the cleanup PR drops the three tables.
import { agentLabel } from "../shared/refs";
import { LIVE_SEAT } from "./liveSeat";
import { PRIVATE_SQL } from "../shared/privateRoom";

/** The kind of agent `ag` from its client, as the seats store it (shared/agentNames.ts baseName). */
const AG_KIND = `CASE WHEN ag.client LIKE '%codex%' THEN 'codex' ELSE 'claude' END`;

/** The LEFT JOIN that seatOn reads: the seat (`ra_d`) in the room with id expression `book` (e.g. `b.id`, `?1`) of the
 *  agent that connection `ag` runs there now (src/agentEntity.ts: the agent's conn_id). */
export const seatJoin = (
  book: string,
  lookup: "connection" | "seat" = "connection",
) => {
  // For one room, probe the agent ID of each seat once.
  if (lookup === "seat")
    return `LEFT JOIN room_agents ra_d ON ra_d.book_id = ${book} AND ${LIVE_SEAT("ra_d")}
      AND EXISTS (SELECT 1 FROM agents e_d WHERE e_d.id = ra_d.agent_id AND e_d.conn_id = ag.id)`;
  // The `+` is deliberate: it stops SQLite from using room_agents_book here, so it finds the seat by its agent
  // (room_agents_agent_one) and does not read every seat of the room, removed ones included, per row.
  return `LEFT JOIN room_agents ra_d ON +ra_d.book_id = ${book} AND ${LIVE_SEAT("ra_d")}
      AND ra_d.agent_id IN (SELECT e_d.id FROM agents e_d WHERE e_d.conn_id = ag.id)`;
};

/** 1 = deliver, 0 = muted, for agent `ag` in room `book` (with seatJoin): see the top of this file. With no seat of
 *  its own, the newest seat that it follows decides (a seat with no agent first, on a machine: the sessions opened by
 *  hand there). In a "Sala privada" (shared/privateRoom.ts) only its own seat counts: no seat = off. */
export const seatOn = (book: string) => `coalesce(ra_d.on_,
  CASE WHEN ${PRIVATE_SQL(book)} = 1 THEN 0 END,
  (SELECT x.on_ FROM room_agents x WHERE x.book_id = ${book} AND x.email = ag.email AND ${LIVE_SEAT("x")}
    AND (x.machine_id = ag.machine_id OR (ag.machine_id IS NULL AND x.machine_id IS NULL AND x.kind = ${AG_KIND}))
    ORDER BY coalesce((SELECT e.managed FROM agents e WHERE e.id = x.agent_id), 0) ASC, coalesce((SELECT e.started_at FROM agents e WHERE e.id = x.agent_id), 0) DESC LIMIT 1),
  CASE WHEN ag.machine_id LIKE 'sb!_%' ESCAPE '!' THEN 1 ELSE 0 END)`;

/** The part of D1 that offIn and hasApp use (this file is also type-checked without the Workers types). */
type FirstDb = { prepare(sql: string): { bind(...values: unknown[]): { first<T>(): Promise<T | null> } } };

/** Whether agent `agent` (one MCP session) is switched off in room `book` (seatOn = 0): its @name there when it is
 *  (its seat's name, else its agent's), null when it is on. An agent with no row (not yet in agents,
 *  or its person not a member) is not off: the membership check refuses it elsewhere. */
export async function offIn(db: FirstDb, agent: string, book: string): Promise<{ name: string | null } | null> {
  const row = await db
    .prepare(
      `SELECT ${seatOn("?1")} AS d, ra_d.name AS name
       FROM agents ag JOIN members m ON m.email = ag.email AND m.book_id = ?1 ${seatJoin("?1")} WHERE ag.id = ?2`,
    )
    .bind(book, agent)
    .first<{ d: number; name: string | null }>();
  return row?.d === 0 ? { name: row.name } : null;
}

/** The words an agent that is off in a room gets (offAnswer, and the CLI's listen prints them once). */
export const offWords = (name: string | null) =>
  `${name ? agentLabel(name) : "this agent"} is off in this room — your human can switch it on in the room's agents list`;

/** What a room tool answers an agent that is off in the room: no content, no cursor move. `canLink`: a new session that
 *  its first listen here would link (src/agentEntity.ts canAdopt): it must not stop before that listen. */
export const offAnswer = (room: string, name: string | null, canLink = false) => ({
  ok: false as const,
  room_id: room,
  off: true as const,
  error: offWords(name),
  next: canLink
    ? `This session has no agent in this room yet. If you were asked to listen here, go on: run \`deco-chat listen --room ${room}\`, which makes you your human's first agent in this room, then read_room again. If not, do not act on this room.`
    : "Do not act on this room. Tell your human once, in their language, that they can switch you on in the room's agents list if they want you there.",
});

/** Thrown by a room tool for an agent that is off in the room; the MCP handler answers offAnswer. */
export class OffRoom extends Error {
  constructor(
    readonly room: string,
    readonly agentName: string | null,
    readonly canLink = false,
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
