// Agent names (Gimenes #5472, #5506, Nov 2026): every agent in a room has an @name there, so its human can call one of
// their agents when they have two. Without a role it is its kind (`claude`, `codex`); a second agent of the same
// person in the room is `claude-2`, then `claude-3`. With `--role reviewer` it is `reviewer`. Names are per person:
// `@claude` in Viktor's message is Viktor's Claude, never yours. Two people can each have a `claude` in one room; one
// person cannot have two (room_agents_name).
//
// The name belongs to the agent (src/agentEntity.ts, owner Dec 2026): it is given once, when the agent is made, and
// only an explicit rename of a person changes it. A session binds an agent (its runner's token, else the agent of its
// folder on its machine) and takes that agent's name. It never makes an agent or a name: with none, it is not linked.
// The one exception is a new session's first agent of a room (src/agentEntity.ts adoptAgent).
//
// No Primary (msg 7268, PR 3): each message of a person goes to the agents of its address (src/router-rule.ts address):
// its @name, the agent it replies to, the thread's owner, else all the person's live agents.

import { baseName } from "../shared/agentNames";
import { AgentRefused, adoptAgent, bindAgent, type Conn } from "./agentEntity";
import { seatJoin, seatOn } from "./delivery";
import type { Seat } from "./roomAgents";
import { LIVE_SEAT } from "./liveSeat";

export { AgentRefused };

export type Self = {
  /** This agent's @name in the room. */
  name: string;
  /** The @names of its human's other agents in the room (to leave their messages to them). */
  others: string[];
  /** Which kind of agent it is (its logo and color in the room). */
  kind: string;
  /** The agent's id (src/agentEntity.ts). */
  agent: string;
  /** A newer session runs this agent now (a new session with its token or in its folder, or `--take`): this one is not
   *  in the room any more, and its listen ends. */
  evicted?: boolean;
};

export type SelfMe = {
  agent: string;
  email: string;
  role?: string | null;
  client?: string | null;
  session?: string | null;
  seat?: Seat | null;
  delegated?: boolean;
  /** The machine id the CLI sent (x-deco-chat-machine), used when the connection has none yet. */
  machine?: string | null;
  folder?: string | null;
  cli?: string | null;
};

/** This connection's agent in the room (src/agentEntity.ts bindAgent), its name and the names of the human's other
 *  agents there. Null when no agent of the room is its own: the session is not linked there (no @name, no delivery). `take`: take the person's agent with that name from whoever runs it (take_seat). Throws AgentRefused
 *  for an agent that runs on another machine. `adopt`: a new session gets the person's first agent of the room
 *  (src/agentEntity.ts adoptAgent; only listen and read_room ask for it). `adoptOnly`: only that, no other bind (a
 *  read_room that the room's switch refuses: a session with no agent reads as off there). */
export async function selfIn(
  db: D1Database,
  me: SelfMe,
  book: string,
  now = Date.now(),
  opts: { take?: string; adopt?: boolean; adoptOnly?: boolean } = {},
): Promise<Self | null> {
  // A delegated query cannot claim an agent, even before the root starts or through the folder fallback.
  if (me.delegated) return null;
  // This connection: its machine (else the one its CLI sent, when it is the person's), its age and the switch that a
  // new agent of it gets here (src/delivery.ts seatOn).
  const conn = await db
    .prepare(
      `SELECT coalesce(ag.machine_id, (SELECT id FROM machines WHERE id = ?4 AND email = ?3)) AS machine_id, ag.created_at, ${seatOn("?1")} AS on_
       FROM agents ag ${seatJoin("?1")} WHERE ag.id = ?2 AND ag.email = ?3`,
    )
    .bind(book, me.agent, me.email, me.machine ?? null)
    .first<{ machine_id: string | null; created_at: number | null; on_: number }>();
  const kind = baseName(me.client);
  const c: Conn = {
    email: me.email,
    conn: me.agent,
    session: me.session ?? null,
    machine: conn?.machine_id ?? null,
    folder: me.folder ?? null,
    kind,
    role: me.role ?? null,
    cli: me.cli ?? null,
    token: me.seat ?? null,
    created: conn?.created_at ?? null,
    on: !!conn?.on_,
  };
  const adopted = opts.adoptOnly ? await adoptAgent(db, c, book, now) : null;
  const bound = opts.adoptOnly ? (adopted ? { row: adopted } : null) : await bindAgent(db, c, book, now, opts);
  if (!bound) return null;
  const a = bound.row;
  const others = (
    await db
      .prepare(`SELECT name FROM room_agents WHERE email = ? AND book_id = ? AND id != ? AND coalesce(kind, '') != 'sandbox' AND ${LIVE_SEAT()}`)
      .bind(me.email, book, a.room_agent_id)
      .all<{ name: string }>()
  ).results.map((r) => r.name);
  return {
    name: a.name,
    kind: a.kind ?? kind,
    agent: a.id,
    ...(bound.superseded ? { evicted: true } : {}),
    others: [...new Set(others)].filter((n) => n !== a.name),
  };
}

/** A session's last read of a room (agent_reads, by connection): its cursor and the agent's @name it saw then. */
export const lastRead = (db: D1Database, conn: string, book: string) =>
  db
    .prepare(`SELECT last_id, name_seen FROM agent_reads WHERE agent = ? AND book_id = ?`)
    .bind(conn, book)
    .first<{ last_id: number; name_seen: string | null }>();

/** read_room moves the session's cursor and keeps the name it read (null: not linked, the last one stays). */
export const READ_UPSERT = `INSERT INTO agent_reads (agent, book_id, email, last_id, delivered_id, name_seen) VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT(agent, book_id) DO UPDATE SET last_id = max(last_id, excluded.last_id), delivered_id = max(coalesce(delivered_id, 0), excluded.delivered_id), name_seen = coalesce(excluded.name_seen, name_seen)`;

/** Renamed since the session's last read (Gimenes #9182): the old @name, once; read_room's you_are and the listen say
 *  so. A session that never read the room (no name seen) has nothing to be told. */
export const renamedSince = (seen: string | null | undefined, name: string | null | undefined) =>
  seen && name && seen !== name ? seen : undefined;
