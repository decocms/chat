// Name collisions (refs plan, PR 3). A mention token is resolved by exact lookup, never split on `-`, so an agent's
// full form (`<handle>-<agent>`, format.ts agentFullName) must read as exactly one thing in its room:
// - check 1: an agent's full form is not a member's @handle;
// - check 2: an agent's full form is not another agent's full form in the room;
// - check 3: a person's new @handle is not an agent's full form in a room they are in (and their own agents' new full
//   forms pass checks 1 and 2).
// The app refuses a create, rename or handle change that breaks one. Existing data may already break one (`roomClashes`,
// the audit): a token that hits both resolves to the person, and the agent's full form is ambiguous.
import { foldHandle } from "../mention";
import { agentShownTag, ownerHandle } from "./format";

export type NamesRoom = {
  /** The members, with their users.handle (null = none yet). */
  people: { email: string; handle: string | null }[];
  /** The agents with a seat in the room (room_agents): `id` is the row's id. */
  agents: { id: string; email: string; name: string }[];
};
/** `person`: the full form equals that member's @handle. `agent`: it equals that other agent's full form. */
export type Clash = {
  full: string;
  agent: string;
  with: { person: string } | { agent: string };
};

/** An agent's full form in `room`, from its members' handles; a channel bot's is its own @handle (the tag that names
 *  it, shared/refs/resolve.ts agentTags), so a bot and an agent, or a bot and a member, never share a tag. */
const fullOf = (room: NamesRoom, a: { email: string; name: string }) =>
  agentShownTag(
    a.name,
    a.email,
    Object.fromEntries(room.people.map((p) => [p.email, p.handle])),
  );

/** Checks 1 and 2 for one agent (new, renamed, or `id` already in the room: it is not compared with itself). */
export function agentClashes(
  room: NamesRoom,
  agent: { id?: string; email: string; name: string },
): Clash[] {
  const full = fullOf(room, agent);
  const agentId = agent.id ?? "";
  const out: Clash[] = [];
  for (const p of room.people)
    if (ownerHandle(p.email, p.handle) === full)
      out.push({ full, agent: agentId, with: { person: p.email } });
  for (const a of room.agents)
    if (a.id !== agent.id && fullOf(room, a) === full)
      out.push({ full, agent: agentId, with: { agent: a.id } });
  return out;
}

/** Check 3 in one room: `email` takes the @handle `wanted`. Its agents' full forms change with it. */
export function handleClashes(
  room: NamesRoom,
  email: string,
  wanted: string,
): Clash[] {
  const handle = foldHandle(wanted);
  const after: NamesRoom = {
    people: room.people.some((p) => p.email === email)
      ? room.people.map((p) => (p.email === email ? { ...p, handle } : p))
      : [...room.people, { email, handle }],
    agents: room.agents,
  };
  const out: Clash[] = [];
  for (const a of after.agents) {
    if (a.email === email) out.push(...agentClashes(after, a));
    else {
      const full = fullOf(after, a);
      if (full === handle)
        out.push({ full, agent: a.id, with: { person: email } });
    }
  }
  return out;
}

/** Every clash in a room (the audit, and a check on join): each pair once. */
export function roomClashes(room: NamesRoom): Clash[] {
  const out: Clash[] = [],
    seen = new Set<string>();
  for (const a of room.agents)
    for (const c of agentClashes(room, a)) {
      const other = "agent" in c.with ? c.with.agent : `p:${c.with.person}`;
      const key = [a.id, other].sort().join("|");
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(c);
    }
  return out;
}
