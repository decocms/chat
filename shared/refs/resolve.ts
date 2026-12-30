// Tokens to ids, given a room (refs plan, item 5): who a message mentions, stored in messages.refs. Pure, no I/O.
import { foldHandle, mentionWho, type MentionPeople } from "../mention";
import { channelBotId } from "../channelBot";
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
export const ROOM_TAGS: ReadonlySet<string> = new Set([
  "room",
  "sala",
  "todos",
]);

/** The tags that name the room's agents: each one's full form (`@<handle>-<agent>`), and a channel bot also by its
 *  own @handle (its seat name, unique with the people's handles, src/handles.ts). A full form wins over a bot's
 *  handle; the first agent with a tag keeps it. */
export function agentTags<A extends { owner: string; name: string }>(
  agents: readonly A[],
  handles: Readonly<Record<string, string | null | undefined>>,
): Map<string, A> {
  const out = new Map<string, A>();
  for (const a of agents) {
    const full = agentTagOf(a.name, a.owner, handles);
    if (!out.has(full)) out.set(full, a);
  }
  for (const a of agents) {
    const own = channelBotId(a.owner) ? foldHandle(a.name) : "";
    if (own && !out.has(own)) out.set(own, a);
  }
  return out;
}

/** What one plain @tag (folded) names in a room: the one rule of the server, linkText and the clients.
 *  1. @room, @sala, @todos: the room, never a person (a person whose handle is `todos` is not reached by it).
 *  2. A member's exact @handle.
 *  3. An agent's full form (`agents`, from agentTags).
 *  4. The looser person tiers (the email before the @, the first name), only if one person matches.
 *  5. A channel bot's @handle. It comes after 4: the namespace (src/handles.ts) checks a bot's handle against people's
 *     handles, not their email or first name, so a bot named "Dex" must not take `@dex` from a member dex@… whose
 *     handle is `dex-silva` (and get the lines meant for them). */
export function resolveTag<A extends { owner: string }>(
  key: string,
  people: MentionPeople,
  agents: ReadonlyMap<string, A>,
): { room: true } | { person: string } | { agent: A } | null {
  if (!key) return null;
  if (ROOM_TAGS.has(key)) return { room: true };
  const exact = mentionWho(key, people, { to: 1 });
  if (exact) return { person: exact };
  const agent = agents.get(key);
  if (agent && !channelBotId(agent.owner)) return { agent };
  const loose = mentionWho(key, people, { from: 1 });
  if (loose) return { person: loose };
  return agent ? { agent } : null;
}
/** Does this text call everyone (@room, @sala, @todos)? The open tab's check (web/features/notifications/policy.ts);
 *  the server reads MessageRefs.room. */
export const mentionsRoom = (text: string) =>
  parseRefs(text).some((t) => ROOM_TAGS.has(t.key));

/** Who `text` mentions. `author`: the human the message is from (an agent's message is from its human). Each token
 *  names one thing at most (resolveTag); a tie between people reaches no one (shared/mention.ts). An agent is named
 *  only by its full form (`@bruna-claude`), by everyone, its own human too: a bare `@claude` is no agent. */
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
  const tags = agentTags(ctx.agents, ctx.handles);
  for (const t of parseRefs(text)) {
    const span = { start: t.start, end: t.end };
    const hit = resolveTag(t.key, people, tags);
    if (hit && "room" in hit) out.room = true;
    else if (hit && "person" in hit)
      out.people.push({ email: hit.person, ...span });
    // Only the full form (or a channel bot's own @handle) names an agent, for everyone, its own human too (Gimenes:
    // no short aliases).
    else if (hit)
      out.agents.push({
        agent_id: hit.agent.agent_id,
        ...span,
        addresses: !t.quoted && hit.agent.owner === author,
      });
    else out.unresolved.push({ raw: t.raw, ...span });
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

/** Does `text` mention the person `email`, as resolveRefs reads it: a person link by its uid (never by its label), a
 *  plain @tag by resolveTag. `room`: @room, @sala and @todos count too (a person's message, not an agent's or @vibe's).
 *  Give the raw text: flattened, a link to a channel bot named like a person (`[@dex](…/a/<id>)`) reads as `@dex`, the
 *  person's @handle (src/book.ts routerInput and readRoom `mentions_you`). */
export function mentionsPerson(
  text: string,
  ctx: RefCtx,
  email: string,
  room = false,
): boolean {
  const refs = resolveRefs(text, ctx, email);
  return refs.people.some((p) => p.email === email) || (room && !!refs.room);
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
