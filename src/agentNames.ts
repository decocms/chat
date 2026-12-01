// Agent names (Gimenes #5472, #5506, Nov 2026): every agent that listens in a room has an @name there, so its human
// can call one of their agents when they have two. Without a role it is its client (`claude`, `codex`); the second of
// the same person in the room is `claude-2`, then `claude-3`. With `--role reviewer` it is `reviewer`. Names are per
// person: `@claude` in Viktor's message is Viktor's Claude, never yours.
//
// The name is the agent's seat in the room (src/roomAgents.ts, msg 7268 PR 2): its room_agents row. A Claude that
// restarts, resumes or runs /clear with its seat (DECO_CHAT_SEAT, given by the runner) comes back as itself; a new
// session without one gets the first free name with the atomic claim; one quiet for days frees its name. Only the seat
// holds the name (msg 7268, PR 5: agent_rooms.name is no longer written or read).
//
// An agent of the person (src/personas.ts) has its own name in every room: a process that runs it takes that name.
//
// No Primary (msg 7268, PR 3): each message of a person goes to the agents of its address (src/router-rule.ts address):
// its @name, the agent it replies to, the thread's owner, else all the person's live agents.

import { NAME_KEEP, baseName } from "../shared/agentNames";
import { seatJoin, seatOn } from "./delivery";
import { rebindSeat, seatName, takeSeat, type Seat, type SeatClaim } from "./roomAgents";

export type Self = {
  /** This agent's @name in the room. */
  name: string;
  /** The @names of its human's other agents in the room (to leave their messages to them). */
  others: string[];
  /** Which kind of agent it is (its logo and color in the room): its agent's kind, else from its client. */
  kind: string;
  /** Another session took this agent's seat (a new session with its seat, or `--take`): it is not in the room any more,
   *  and its listen ends. */
  evicted?: boolean;
};

/** This agent's name in the room (its seat, src/roomAgents.ts) and the
 *  names of the human's other agents there. `take`: take the person's seat with that name from whoever holds it
 *  (take_seat). Three D1 reads; writes only when the seat changes. */
export async function selfIn(
  db: D1Database,
  me: { agent: string; email: string; role?: string | null; client?: string | null; session?: string | null; seat?: Seat | null },
  book: string,
  now = Date.now(),
  opts: { take?: string } = {},
): Promise<Self> {
  // Its seat first (x-deco-chat-seat, or --take): the row then tells which agent (persona) this process runs.
  const pre: SeatClaim = { email: me.email, book, name: opts.take ?? "", agent: me.agent, session: me.session ?? null, persona: null, machine: null, kind: baseName(me.client), role: me.role ?? null, on: 0 };
  const bound = opts.take ? await takeSeat(db, pre, now) : me.seat ? await rebindSeat(db, pre, me.seat, now).catch((e) => (console.error("room_agents seat", String(e)), null)) : null;
  if (bound?.persona)
    await db.prepare(`UPDATE agents SET persona_id = ?1, machine_id = coalesce((SELECT machine_id FROM agent_personas WHERE id = ?1), machine_id) WHERE id = ?2 AND email = ?3`).bind(bound.persona, me.agent, me.email).run();
  // This process: its machine and its switch here (its seat's, or the one its new seat gets, src/delivery.ts seatOn).
  const self = await db
    .prepare(`SELECT ag.machine_id, ${seatOn("?1")} AS on_ FROM agents ag ${seatJoin("?1")} WHERE ag.id = ?2 AND ag.email = ?3`)
    .bind(book, me.agent, me.email)
    .first<{ machine_id: string | null; on_: number }>();
  // The person's agents (src/personas.ts): a process that runs one has its name; the others' names are taken.
  const personas = (
    await db
      .prepare(`SELECT p.id, p.name, p.kind, p.id = (SELECT persona_id FROM agents WHERE id = ?) AS mine FROM agent_personas p WHERE p.email = ?`)
      .bind(me.agent, me.email)
      .all<{ id: string; name: string; kind: string; mine: number }>()
  ).results;
  const own = personas.find((p) => p.mine);
  const kind = own?.kind ?? baseName(me.client);
  // The agent's name wins over a role (Gimenes #6546): the room's list (shared/callable.ts) shows the agent by its name,
  // so its messages sign with that name too. Without either: the first free name of its kind, never another agent's.
  const seat = await seatName(
    db,
    {
      ...pre,
      name: "",
      persona: own?.id ?? null,
      machine: self?.machine_id ?? null,
      kind,
      on: self?.on_ ?? 0,
      want: own?.name || me.role || null,
      base: baseName(me.client),
      avoid: personas.filter((p) => !p.mine).map((p) => p.name),
    },
    now,
  );
  const name = seat.name;
  // The person's other seats here (not a sandbox's: that is a handle): each one with an agent, and each one whose
  // session called within NAME_KEEP. "@claude do X" while only claude-3 listens is for claude, not claude-3 (Gimenes
  // #6546).
  const seats = (
    await db
      .prepare(`SELECT name, agent_id, persona_id, lease_at FROM room_agents WHERE email = ? AND book_id = ? AND coalesce(kind, '') != 'sandbox'`)
      .bind(me.email, book)
      .all<{ name: string; agent_id: string | null; persona_id: string | null; lease_at: number | null }>()
  ).results;
  const kept = seats.filter((r) => r.agent_id !== me.agent && r.name !== name && (r.persona_id || now - (r.lease_at ?? 0) < NAME_KEEP));
  return {
    name,
    kind,
    ...(seat.evicted ? { evicted: true } : {}),
    others: [...new Set([...kept.map((r) => r.name!), ...personas.filter((p) => !p.mine).map((p) => p.name)])].filter((n) => n !== name),
  };
}
