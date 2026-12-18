// Tokens to ids, given a room (refs plan, item 5): who a message mentions, stored in messages.refs. Pure, no I/O.
import { mentionWho } from "../mention";
import { agentTagOf } from "./format";
import { parseRefs } from "./parse";
import { mentionLinks } from "../inline/mention";

/** A room as resolve reads it: its members (names, handles) and its agents (live seats), by agent id. */
export type RefCtx = {
  members: readonly string[];
  names: Readonly<Record<string, string>>;
  handles: Readonly<Record<string, string>>;
  agents: readonly { agent_id: string; owner: string; name: string }[];
  /** users.uid → email, for person links (`/u/:uid`); without it a person link names no one. */
  uids?: Readonly<Record<string, string>>;
  /** The origin the server writes links with (its PUBLIC_ORIGIN): links on it are read as well as on APP_ORIGINS. */
  origin?: string;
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
export const ROOM_TAGS = new Set(["room", "sala", "todos"]);
/** Does this text call everyone (@room, @sala, @todos)? The open tab's check (web/features/notifications/policy.ts);
 *  the server reads MessageRefs.room. */
export const mentionsRoom = (text: string) =>
  parseRefs(text).some((t) => ROOM_TAGS.has(t.key));

/** Who `text` mentions. `author`: the human the message is from (an agent's message is from its human). A token can
 *  hit a person and an agent at once, as today; a tie between people reaches no one (shared/mention.ts). An agent is
 *  named only by its full form (`@bruna-claude`), by everyone, its own human too: a bare `@claude` is no agent. */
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
    ctx.agents.map((a) => [agentTagOf(a.name, a.owner, ctx.handles), a]),
  );
  for (const t of parseRefs(text)) {
    const span = { start: t.start, end: t.end };
    if (ROOM_TAGS.has(t.key)) {
      out.room = true;
      continue;
    }
    const who = mentionWho(t.key, people);
    // A full form that is also a person's tag (an old collision, shared/refs/collide.ts): the person wins.
    // Only the full form names an agent, for everyone, its own human too (Gimenes: no short aliases).
    const agent = who ? undefined : full.get(t.key);
    if (who) out.people.push({ email: who, ...span });
    if (agent)
      out.agents.push({
        agent_id: agent.agent_id,
        ...span,
        addresses: !t.quoted && agent.owner === author,
      });
    if (!who && !agent) out.unresolved.push({ raw: t.raw, ...span });
  }
  // Mention links (shared/inline/mention.ts, mentions-as-links plan §6): the id decides, never the label. Only a seated
  // agent or a member counts; a link on a quote line can notify, never address.
  for (const l of mentionLinks(text, ctx.origin)) {
    const span = { start: l.start, end: l.end };
    if (l.kind === "agent") {
      const seat = ctx.agents.find((a) => a.agent_id === l.id);
      if (seat)
        out.agents.push({
          agent_id: seat.agent_id,
          ...span,
          addresses: !l.quoted && seat.owner === author,
        });
    } else {
      const email = ctx.uids?.[l.id];
      if (email && ctx.members.includes(email))
        out.people.push({ email, ...span });
    }
  }
  out.people.sort((x, y) => x.start - y.start);
  out.agents.sort((x, y) => x.start - y.start);
  return out;
}

/** The agents a message's refs address (unquoted, by their human or one of its agents): the router's @ step by id
 *  (src/router-rule.ts address). null = no refs (not written yet, or unreadable): the step reads @names. */
export function addressedIds(
  refs: MessageRefs | string | null | undefined,
): string[] | null {
  if (!refs) return null;
  let r: unknown = refs;
  if (typeof refs === "string")
    try {
      r = JSON.parse(refs);
    } catch {
      return null;
    }
  const agents = (r as { agents?: unknown }).agents;
  if (!Array.isArray(agents)) return null;
  return agents.flatMap((a: { agent_id?: unknown; addresses?: unknown }) =>
    a && a.addresses === true && typeof a.agent_id === "string"
      ? [a.agent_id]
      : [],
  );
}
