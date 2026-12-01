// Agent names (Gimenes #5472, #5506, Nov 2026): every agent in a room has an @name there, so its human can call one of
// their agents when they have two. Without a role it is its kind (`claude`, `codex`); a second agent of the same
// person in the room is `claude-2`, then `claude-3`. With `--role reviewer` it is `reviewer`. Names are per person:
// `@claude` in Viktor's message is Viktor's Claude, never yours. Two people can each have a `claude` in one room; one
// person cannot have two (room_agents_name).
//
// The name belongs to the agent (src/agentEntity.ts, owner Dec 2026): it is given once, when the agent is made, and
// only an explicit rename of a person changes it. A session binds an agent (its runner's token, else the agent of its
// folder on its machine) and takes that agent's name; it never makes a name for an agent that exists.
//
// No Primary (msg 7268, PR 3): each message of a person goes to the agents of its address (src/router-rule.ts address):
// its @name, the agent it replies to, the thread's owner, else all the person's live agents.

import { baseName } from "../shared/agentNames";
import { AgentRefused, bindAgent } from "./agentEntity";
import { seatJoin, seatOn } from "./delivery";
import type { Seat } from "./roomAgents";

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
  /** The machine id the CLI sent (x-deco-chat-machine), used when the connection has none yet. */
  machine?: string | null;
  folder?: string | null;
  cli?: string | null;
};

/** This connection's agent in the room (src/agentEntity.ts bindAgent), its name and the names of the human's other
 *  agents there. `take`: take the person's agent with that name from whoever runs it (take_seat). Throws AgentRefused
 *  for an agent that runs on another machine. */
export async function selfIn(db: D1Database, me: SelfMe, book: string, now = Date.now(), opts: { take?: string } = {}): Promise<Self> {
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
  const bound = await bindAgent(
    db,
    {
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
    },
    book,
    now,
    opts,
  );
  const a = bound.row;
  // A runner's agent: its connection follows that runner group's switch in the rooms where it has no agent yet
  // (src/delivery.ts seatOn).
  if (a.persona_id && !bound.superseded)
    await db.prepare(`UPDATE agents SET persona_id = ?1 WHERE id = ?2 AND email = ?3 AND persona_id IS NOT ?1`).bind(a.persona_id, me.agent, me.email).run();
  const others = (
    await db
      .prepare(`SELECT name FROM room_agents WHERE email = ? AND book_id = ? AND id != ? AND coalesce(kind, '') != 'sandbox'`)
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
