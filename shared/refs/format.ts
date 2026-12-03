// Ids and names to what people and agents read. PR 1 of the refs plan: the labels that call sites built by hand,
// moved here with the same bytes, and the agent full form (`<agent>-<handle>`, refs plan PR 3).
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

/** An agent's full form, `<agent>-<handle>` (`@claude-bruna`): how anyone other than its human names it. Derived,
 *  never stored. */
export const agentFullName = (name: string, handle: string) =>
  foldHandle(`${name}-${handle}`);
