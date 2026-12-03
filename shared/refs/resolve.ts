// Tokens to ids, given a room (refs plan, item 5): who a message mentions, stored in messages.refs. Pure, no I/O.
import { mentionWho } from "../mention";
import { agentFullName, ownerHandle } from "./format";
import { parseRefs } from "./parse";

/** A room as resolve reads it: its members (names, handles) and its agents (live seats), by agent id. */
export type RefCtx = {
  members: readonly string[];
  names: Readonly<Record<string, string>>;
  handles: Readonly<Record<string, string>>;
  agents: readonly { agent_id: string; owner: string; name: string }[];
};
export type MessageRefs = {
  people: { email: string; start: number; end: number }[];
  /** `addresses`: the tag may wake the agent (not quoted, and the author is the agent's human or one of its agents). */
  agents: {
    agent_id: string;
    start: number;
    end: number;
    addresses: boolean;
  }[];
  room?: true;
  unresolved: { raw: string; start: number; end: number }[];
};

/** @room, @sala, @todos: everyone (src/mentionmail.ts ROOM_TAGS). */
const ROOM_TAGS = new Set(["room", "sala", "todos"]);

/** Who `text` mentions. `author`: the human the message is from (an agent's message is from its human). A token can
 *  hit a person and an agent at once, as today; a tie between people reaches no one (shared/mention.ts). An agent is
 *  named by its full form (`@claude-bruna`), or by its short name (`@claude`) only by its own human. */
export function resolveRefs(
  text: string,
  ctx: RefCtx,
  author: string,
): MessageRefs {
  const out: MessageRefs = { people: [], agents: [], unresolved: [] };
  const people = {
    members: ctx.members,
    names: ctx.names,
    handles: ctx.handles,
  };
  const full = new Map(
    ctx.agents.map((a) => [
      agentFullName(a.name, ownerHandle(a.owner, ctx.handles[a.owner])),
      a,
    ]),
  );
  for (const t of parseRefs(text)) {
    const span = { start: t.start, end: t.end };
    if (ROOM_TAGS.has(t.key)) {
      out.room = true;
      continue;
    }
    const who = mentionWho(t.key, people);
    // A full form that is also a person's tag (an old collision, shared/refs/collide.ts): the person wins.
    const byFull = who ? undefined : full.get(t.key);
    const agent =
      byFull ?? ctx.agents.find((a) => a.owner === author && a.name === t.key);
    if (who) out.people.push({ email: who, ...span });
    if (agent)
      out.agents.push({
        agent_id: agent.agent_id,
        ...span,
        addresses: !t.quoted && agent.owner === author,
      });
    if (!who && !agent) out.unresolved.push({ raw: t.raw, ...span });
  }
  return out;
}
