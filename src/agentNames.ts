// Agent names (Gimenes #5472, #5506, Nov 2026): every agent that listens in a room has an @name there, so its human
// can call one of their agents when they have two. Without a role it is its client (`claude`, `codex`); the second of
// the same person in the room is `claude-2`, then `claude-3`. With `--role reviewer` it is `reviewer`. Names are per
// person: `@claude` in Viktor's message is Viktor's Claude, never yours.
//
// The name is the agent's seat in the room (src/roomAgents.ts, msg 7268 PR 2): its room_agents row. A Claude that
// restarts, resumes or runs /clear with its seat (DECO_CHAT_SEAT, given by the runner) comes back as itself; a new
// session without one gets the first free name with the atomic claim; one quiet for days frees its name.
// agent_rooms.name only mirrors the seat for the code that still reads it.
//
// An agent of the person (src/personas.ts) has its own name in every room: a process that runs it takes that name.
//
// One Primary per person and room (as before PR 2): the active agent without a role that is on in the room
// (src/delivery.ts), then the one listening to this room rather than to all rooms, then the lowest name (`claude` before
// `claude-2`, `claude` before `codex`). Before, only the name counted: a Claude of the person listening to every room,
// or one switched off here, kept `claude` and took the messages from the room's own Claude (`claude-2`) (Gui #7251).
// Only the Primary gets what its human writes without an @; the others wake for their @name (shared/roles.ts wakes).

import { LISTEN_FRESH } from "./person";
import { NAME_KEEP, baseName, byName } from "../shared/agentNames";
import { DELIVERS, deliveryJoins } from "./delivery";
import { rebindSeat, seatName, takeSeat, type Seat, type SeatClaim } from "./roomAgents";

export type Self = {
  /** This agent's @name in the room. */
  name: string;
  /** It gets its human's messages that name no agent. */
  primary: boolean;
  /** The @names of its human's other agents in the room (to leave their messages to them). */
  others: string[];
  /** Which kind of agent it is (its logo and color in the room): its agent's kind, else from its client. */
  kind: string;
  /** Another session took this agent's seat (a new session with its seat, or `--take`): it is not in the room any more,
   *  and its listen ends. */
  evicted?: boolean;
};

type Row = { agent: string; name: string | null; role: string | null; listening_at: number | null; listen_room: string | null; seen_at: number | null; on_: number; machine_id: string | null };

/** This agent's name in the room (its seat, src/roomAgents.ts), whether it is its human's Primary there, and the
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
  const rows = (
    await db
      .prepare(
        `SELECT ag.id AS agent, ar.name, ag.role, ag.listening_at, ag.listen_room, ag.seen_at, ${DELIVERS} AS on_, ag.machine_id
         FROM agents ag LEFT JOIN agent_rooms ar ON ar.agent = ag.id AND ar.book_id = ?1 ${deliveryJoins("?1")}
         WHERE ag.email = ?2 AND (ar.name IS NOT NULL OR ag.id = ?3)`,
      )
      .bind(book, me.email, me.agent)
      .all<Row>()
  ).results;
  // The person's agents (src/personas.ts): a process that runs one has its name; the others' names are taken.
  const personas = (
    await db
      .prepare(`SELECT p.id, p.name, p.kind, p.id = (SELECT persona_id FROM agents WHERE id = ?) AS mine FROM agent_personas p WHERE p.email = ?`)
      .bind(me.agent, me.email)
      .all<{ id: string; name: string; kind: string; mine: number }>()
  ).results;
  const own = personas.find((p) => p.mine);
  const kind = own?.kind ?? baseName(me.client);
  const self = rows.find((r) => r.agent === me.agent);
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
  // The old readers of agent_rooms.name (the router, the room's list) see the seat; another of the person's agents that
  // still had this name there (it lost the seat) loses it.
  if (!seat.evicted && self?.name !== name)
    await db.batch([
      db
        .prepare(`UPDATE agent_rooms SET name = NULL WHERE book_id = ?1 AND name = ?2 AND agent != ?3 AND agent IN (SELECT id FROM agents WHERE email = ?4)`)
        .bind(book, name, me.agent, me.email),
      db.prepare(`INSERT INTO agent_rooms (agent, book_id, name) VALUES (?, ?, ?) ON CONFLICT(agent, book_id) DO UPDATE SET name = excluded.name`).bind(me.agent, book, name),
    ]);
  const kept = rows.filter((r) => r.agent !== me.agent && r.name !== name && now - (r.seen_at ?? r.listening_at ?? 0) < NAME_KEEP);
  // Listening now, to this room or to all of theirs.
  const active = kept.filter((r) => r.listening_at && now - r.listening_at < LISTEN_FRESH && (!r.listen_room || r.listen_room === book));
  // The caller is active (it is calling). A role agent is never the Primary. Order: on in the room, listening to this
  // room, name.
  const rank = (r: Pick<Row, "on_" | "listen_room"> | undefined, n: string) => [r?.on_ ? 0 : 1, r?.listen_room === book ? 0 : 1, n] as const;
  const before = (a: ReturnType<typeof rank>, b: ReturnType<typeof rank>) => a[0] - b[0] || a[1] - b[1] || byName(a[2], b[2]);
  const primary = !seat.evicted && !me.role && !active.some((r) => !r.role && before(rank(r, r.name!), rank(self, name)) < 0);
  // Others: its human's other processes here and every other agent of theirs, with or without a process. "@claude do X"
  // while only claude-3 listens is for claude, not claude-3 (Gimenes #6546).
  return {
    name,
    primary,
    kind,
    ...(seat.evicted ? { evicted: true } : {}),
    others: [...new Set([...kept.map((r) => r.name!), ...personas.filter((p) => !p.mine).map((p) => p.name)])].filter((n) => n !== name),
  };
}
