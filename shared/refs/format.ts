// Ids and names to what people and agents read. PR 1 of the refs plan: the labels that call sites built by hand,
// moved here with the same bytes, and the agent full form (`<handle>-<agent>`, refs plan PR 3;
// it was `<agent>-<handle>` for a few hours, and resolve still reads that order: agentOldFullName).
import { foldHandle } from "../mention";

/** An agent's handle as it is written in a message and in tool results: `@<name>`. */
export const agentLabel = (name: string) => `@${name}`;

/** "Claude de Ana": an agent message's author line, from its `via` (the agent kind's label) and its human's name. */
export const viaLabel = (via: string | null | undefined, owner: string) =>
  `${via || "Claude"} de ${owner}`;

/** read_room's `you_are` for an agent with a seat (src/agent.ts). No `primary` field (msg 7268, PR 3: there is no
 *  Primary). It was kept as `true` for older CLIs, but no CLI reads it and agents with an older plugin text took it as
 *  "I am the Primary" (msg 7390). */
export const youAre = (self: { name: string; evicted?: boolean }) => ({
  name: agentLabel(self.name),
  ...(self.evicted ? { evicted: true } : {}),
  note: self.evicted
    ? `Another session of your human took ${agentLabel(self.name)} in this room (a newer session, or --take). Do not act here; stop listening. To take it back: deco-chat listen --take ${agentLabel(self.name)}.`
    : "A message of your human is for you unless it has not_for_you: true. to_agent lists all the agents that get it: when it lists more than you, ack doing before any work. If ack returns claimed: false, or the message has claimed_by that is not you, another agent took it: do not act on it and do not reply. queued: the agents it is for are offline and it waits for them.",
});

/** The @handle a person is written as when their agent's full form is built: their users.handle, else their email's
 *  local part, folded (shared/mention.ts foldHandle). */
export const ownerHandle = (email: string, handle: string | null | undefined) =>
  foldHandle(handle || email.split("@")[0] || "");

/** An agent's full form, `<handle>-<agent>` (`@bruna-claude`): how anyone other than its human names it. The person
 *  comes first, so typing their handle finds their agents (Gimenes). Derived, never stored. */
export const agentFullName = (name: string, handle: string) =>
  foldHandle(`${handle}-${name}`);
/** The full form as it first shipped, `<agent>-<handle>` (`@claude-bruna`): read by resolve when it names exactly one
 *  agent and nothing else, so messages written then keep resolving. Never written. */
export const agentOldFullName = (name: string, handle: string) =>
  foldHandle(`${name}-${handle}`);

/** The room's agents by the full form a text names them with (a message with no refs: a live one before its refs
 *  are written, or an old cached one): `<handle>-<agent>`, and the old `<agent>-<handle>` when exactly one agent has it
 *  and it is no agent's full form (as shared/refs/resolve.ts reads it). Keyed by folded tag, valued by agent id. */
export function agentFullForms(agents: RefAgents): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [id, a] of Object.entries(agents)) if (a.full) out[a.full] = id;
  const old = new Map<string, string | null>();
  for (const [id, a] of Object.entries(agents)) {
    if (!a.full) continue;
    const handle = a.full.slice(
      0,
      a.full.length - foldHandle(a.name).length - 1,
    );
    const key = agentOldFullName(a.name, handle);
    old.set(key, old.has(key) || key in out ? null : id);
  }
  for (const [key, id] of old) if (id) out[key] = id;
  return out;
}

/** The agents a client knows by id (the room's roster, or read_room's participants): their current @name and person. */
export type RefAgents = Readonly<
  Record<string, { name: string; email: string; full?: string }>
>;
/** A message's refs by tag (refs plan, item 10): what each @tag in `text` was resolved to when it was posted. The
 *  chips read this first and fall back to the text. Keyed by the folded tag, so a slice of the text finds it too. */
export type RefTags = Readonly<
  Record<string, { agent_id: string } | { email: string }>
>;
export function refTags(
  text: string,
  refs:
    | {
        people: readonly { email: string; start: number; end: number }[];
        agents: readonly { agent_id: string; start: number; end: number }[];
      }
    | null
    | undefined,
): RefTags | undefined {
  if (!refs || (!refs.people.length && !refs.agents.length)) return undefined;
  const out: Record<string, { agent_id: string } | { email: string }> = {};
  const key = (start: number, end: number) =>
    foldHandle(text.slice(start + 1, end));
  for (const p of refs.people) out[key(p.start, p.end)] ??= { email: p.email };
  for (const a of refs.agents)
    out[key(a.start, a.end)] = { agent_id: a.agent_id };
  return out;
}
/** `text` with each resolved @tag written in its canonical form, for a copy or a quote (output only; the stored text
 *  never changes): an agent as `@<handle>-<agent>` under its current name, a person as their @handle. What the
 *  client does not know stays as typed. */
export function canonicalText(
  text: string,
  refs:
    | {
        people: readonly { email: string; start: number; end: number }[];
        agents: readonly { agent_id: string; start: number; end: number }[];
      }
    | null
    | undefined,
  agents: RefAgents,
  handles: Readonly<Record<string, string>> = {},
): string {
  if (!refs) return text;
  const edits = [
    ...refs.agents.flatMap((a) => {
      const seat = agents[a.agent_id];
      return seat
        ? [
            {
              ...a,
              to: `@${seat.full ?? agentFullName(seat.name, ownerHandle(seat.email, handles[seat.email]))}`,
            },
          ]
        : [];
    }),
    ...refs.people.flatMap((p) =>
      handles[p.email] && !refs.agents.some((a) => a.start === p.start)
        ? [{ ...p, to: `@${handles[p.email]}` }]
        : [],
    ),
  ]
    .filter((e) => text[e.start] === "@" && e.end <= text.length)
    .sort((x, y) => y.start - x.start);
  let out = text;
  for (const e of edits) out = out.slice(0, e.start) + e.to + out.slice(e.end);
  return out;
}
