// Agent names (Gimenes #5472, #5506, Nov 2026): every agent that listens in a room has an @name there, so its human
// can call one of their agents when they have two. Without a role it is its client (`claude`, `codex`); the second of
// the same person in the room is `claude-2`, then `claude-3`. With `--role reviewer` it is `reviewer`. Names are per
// person: `@claude` in Viktor's message is Viktor's Claude, never yours. A name is kept per agent and room
// (agent_rooms.name), so a Claude that restarts comes back as itself; one quiet for days frees its name.
//
// An agent of the person (src/personas.ts) has its own name in every room: a process that runs it takes that name.
//
// One Primary per person and room: the active agent without a role that is on in the room (src/delivery.ts), then the
// one listening to this room rather than to all rooms, then the lowest name (`claude` before `claude-2`, `claude`
// before `codex`). Before, only the name counted: a Claude of the person listening to every room, or one switched off
// here, kept `claude` and took the messages from the room's own Claude (`claude-2`) (Gui #7251). Only the Primary gets what its human writes without an @; the others wake for their
// @name (shared/roles.ts wakes).

import { LISTEN_FRESH } from "./person";
import { NAME_KEEP, baseName, byName, freeName } from "../shared/agentNames";
import { DELIVERS, deliveryJoins } from "./delivery";
import { claimSeat } from "./roomAgents";

export type Self = {
  /** This agent's @name in the room. */
  name: string;
  /** It gets its human's messages that name no agent. */
  primary: boolean;
  /** The @names of its human's other agents in the room (to leave their messages to them). */
  others: string[];
  /** Which kind of agent it is (its logo and color in the room): its agent's kind, else from its client. */
  kind: string;
};

type Row = { agent: string; name: string | null; role: string | null; listening_at: number | null; listen_room: string | null; seen_at: number | null; on_: number; machine_id: string | null };

/** agent|room|name|session|on → when this isolate last wrote that seat (src/roomAgents.ts): at most once a minute, or
 *  at once when one of these changes. */
const seatWritten = new Map<string, number>();
const SEAT_EVERY = 60_000;

/** This agent's name in the room (given on first use and kept), whether it is its human's Primary there, and the
 *  names of the human's other agents there. Two D1 reads; a write only the first time. */
export async function selfIn(
  db: D1Database,
  me: { agent: string; email: string; role?: string | null; client?: string | null; session?: string | null },
  book: string,
  now = Date.now(),
): Promise<Self> {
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
  const persona = own?.name ?? null;
  const kept = rows.filter((r) => r.agent !== me.agent && now - (r.seen_at ?? r.listening_at ?? 0) < NAME_KEEP);
  // The agent's name wins over a role (Gimenes #6546): the room's list (shared/callable.ts) shows the agent by its name,
  // so its messages sign with that name too.
  let name = persona || me.role || rows.find((r) => r.agent === me.agent)?.name || null;
  const taken = [...kept.map((r) => r.name!), ...personas.filter((p) => !p.mine).map((p) => p.name)];
  // A role or an agent is its name; a kept name a newer agent (or one of the person's agents) took meanwhile is given
  // again.
  if (!me.role && !persona && (!name || taken.includes(name))) name = freeName(baseName(me.client), taken);
  if (rows.find((r) => r.agent === me.agent)?.name !== name)
    await db
      .prepare(`INSERT INTO agent_rooms (agent, book_id, name) VALUES (?, ?, ?) ON CONFLICT(agent, book_id) DO UPDATE SET name = excluded.name`)
      .bind(me.agent, book, name)
      .run();
  // Shadow mode (src/roomAgents.ts): the seat in room_agents follows the name given above. It never changes the name or
  // the Primary, and a failed write does not fail the call.
  const kind = own?.kind ?? baseName(me.client);
  const on = rows.find((r) => r.agent === me.agent)?.on_ ?? 0;
  const seatKey = `${me.agent}|${book}|${name}|${me.session ?? ""}|${on}`;
  if (now - (seatWritten.get(seatKey) ?? 0) > SEAT_EVERY) {
    if (seatWritten.size > 20_000) seatWritten.clear();
    seatWritten.set(seatKey, now);
    const machine = rows.find((r) => r.agent === me.agent)?.machine_id ?? null;
    await claimSeat(db, { email: me.email, book, name: name!, agent: me.agent, session: me.session ?? null, persona: own?.id ?? null, machine, kind, role: me.role ?? null, on }, now).catch((e) => {
      seatWritten.delete(seatKey);
      console.error("room_agents", String(e));
    });
  }
  // Listening now, to this room or to all of theirs.
  const active = kept.filter((r) => r.listening_at && now - r.listening_at < LISTEN_FRESH && (!r.listen_room || r.listen_room === book));
  // The caller is active (it is calling). A role agent is never the Primary. Order: on in the room, listening to this
  // room, name.
  const mine = rows.find((r) => r.agent === me.agent);
  const rank = (r: Pick<Row, "on_" | "listen_room"> | undefined, n: string) => [r?.on_ ? 0 : 1, r?.listen_room === book ? 0 : 1, n] as const;
  const before = (a: ReturnType<typeof rank>, b: ReturnType<typeof rank>) => a[0] - b[0] || a[1] - b[1] || byName(a[2], b[2]);
  const primary = !me.role && !active.some((r) => !r.role && before(rank(r, r.name!), rank(mine, name!)) < 0);
  // Others: its human's other processes here and every other agent of theirs, with or without a process. "@claude do X"
  // while only claude-3 listens is for claude, not claude-3 (Gimenes #6546).
  return { name: name!, primary, kind, others: [...new Set([...kept.map((r) => r.name!), ...personas.filter((p) => !p.mine).map((p) => p.name)])].filter((n) => n !== name) };
}
