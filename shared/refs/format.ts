// Ids and names to what people and agents read. PR 1 of the refs plan: the labels that call sites built by hand,
// moved here with the same bytes, and the agent full form (`<handle>-<agent>`, refs plan PR 3): the only way an agent
// is mentioned, by everyone.
import { channelBotId } from "../channelBot";
import { foldHandle } from "../mention";

/** An agent's handle as it is written in a message and in tool results: `@<name>`. */
export const agentLabel = (name: string) => `@${name}`;

/** "Claude de Ana": an agent message's author line, from its `via` (the agent kind's label) and its human's name. */
export const viaLabel = (via: string | null | undefined, owner: string) =>
  `${via || "Claude"} de ${owner}`;

/** you_are's note (shared/agentRules.ts says the same): the server decides who a message is for, by agent id. */
export const YOU_ARE_NOTE =
  "Your name can change: read you_are again in each read_room. A message of your human is for you unless it has not_for_you: true. A post of another of your human's agents is for you only when it mentions you or replies to you. to_agent_ids lists the ids of the agents that get it, and yours is you_are.agent_id. Never decide by comparing @names in the text. to_agent lists the same agents by their current names: when it lists more than you, ack doing before any work. If ack returns claimed: false, or the message has claimed_by_id that is not your agent_id, another agent took it: do not act on it and do not reply. queued: the agents it is for are offline and it waits for them.";

/** read_room's `you_are` for an agent with a seat (src/agent.ts). No `primary` field (msg 7268, PR 3: there is no
 *  Primary). It was kept as `true` for older CLIs, but no CLI reads it and agents with an older plugin text took it as
 *  "I am the Primary" (msg 7390). `renamedFrom`: its name when this session last read the room, if a person renamed it
 *  since (Gimenes #9182): `renamed_from` and the note say so, once. */
export const youAre = (self: {
  name: string;
  evicted?: boolean;
  renamedFrom?: string;
}) => ({
  name: agentLabel(self.name),
  ...(self.evicted ? { evicted: true } : {}),
  ...(self.renamedFrom && !self.evicted
    ? { renamed_from: agentLabel(self.renamedFrom) }
    : {}),
  note: self.evicted
    ? `Another session of your human took ${agentLabel(self.name)} in this room (a newer session, or --take). Do not act here; stop listening. To take it back: deco-chat listen --take ${agentLabel(self.name)}.`
    : `${self.renamedFrom ? `You were renamed from ${agentLabel(self.renamedFrom)} to ${agentLabel(self.name)}: messages to ${agentLabel(self.name)} are for you, and so are the ones to ${agentLabel(self.renamedFrom)} from before. ` : ""}${YOU_ARE_NOTE}`,
});

/** The @handle a person is written as when their agent's full form is built: their users.handle, else their email's
 *  local part, folded (shared/mention.ts foldHandle). */
export const ownerHandle = (email: string, handle: string | null | undefined) =>
  foldHandle(handle || email.split("@")[0] || "");

/** An agent's full form, `<handle>-<agent>` (`@bruna-claude`): how anyone other than its human names it. The person
 *  comes first, so typing their handle finds their agents (Gimenes). Derived, never stored. */
export const agentFullName = (name: string, handle: string) =>
  foldHandle(`${handle}-${name}`);
/** The full form of `email`'s agent `name`, from the room's handles (email → users.handle). */
export const agentTagOf = (
  name: string,
  email: string,
  handles: Readonly<Record<string, string | null | undefined>>,
) => agentFullName(name, ownerHandle(email, handles[email]));

/** An agent as people read it (a mention's label, a chip, a quote): its full form, but a channel bot by its own @name.
 *  A bot has no person: its owner is a synthetic `bot-<id>@channel.invalid` that is never shown (Gimenes: "@dex", not
 *  "@bot-<id>-dex"). Only the label: what a typed full form names is still agentTagOf's. */
export const agentShownTag = (
  name: string,
  email: string,
  handles: Readonly<Record<string, string | null | undefined>>,
) =>
  channelBotId(email) ? foldHandle(name) : agentTagOf(name, email, handles);

/** The room's agents by the full form a text names them with (a message with no refs: a live one before its refs
 *  are written, or an old cached one). Keyed by folded tag, valued by agent id. */
export function agentFullForms(agents: RefAgents): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [id, a] of Object.entries(agents)) if (a.full) out[a.full] = id;
  return out;
}

/** The agents a client knows by id (the room's roster, or read_room's participants): their current @name and person. */
export type RefAgents = Readonly<
  Record<
    string,
    { name: string; email: string; full?: string; avatar?: number }
  >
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
              to: `@${seat.full ?? agentTagOf(seat.name, seat.email, handles)}`,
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
