// Tokens to ids, given a room (refs plan, item 5): who a message mentions, stored in messages.refs. Pure, no I/O.
import { mentionWho } from "../mention";
import { agentFullName, agentOldFullName, ownerHandle } from "./format";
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

/** The old order, `<agent>-<handle>` (format.ts agentOldFullName), by key: only a key that one agent has and that is no
 *  agent's full form. A person's tag still wins over it. */
function oldFullForms(ctx: RefCtx, full: ReadonlyMap<string, unknown>) {
  const out = new Map<string, RefCtx["agents"][number] | null>();
  for (const a of ctx.agents) {
    const key = agentOldFullName(
      a.name,
      ownerHandle(a.owner, ctx.handles[a.owner]),
    );
    out.set(key, out.has(key) || full.has(key) ? null : a);
  }
  return out;
}

/** Who `text` mentions. `author`: the human the message is from (an agent's message is from its human). A token can
 *  hit a person and an agent at once, as today; a tie between people reaches no one (shared/mention.ts). An agent is
 *  named only by its full form (`@bruna-claude`), by everyone, its own human too: a bare `@claude` is no agent. The old order
 *  (`@claude-bruna`) still names it when it names nothing else. */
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
  const old = oldFullForms(ctx, full);
  for (const t of parseRefs(text)) {
    const span = { start: t.start, end: t.end };
    if (ROOM_TAGS.has(t.key)) {
      out.room = true;
      continue;
    }
    const who = mentionWho(t.key, people);
    // A full form that is also a person's tag (an old collision, shared/refs/collide.ts): the person wins.
    const byFull = who ? undefined : full.get(t.key);
    // Only the full form names an agent, for everyone, its own human too (Gimenes: no short aliases).
    const agent = byFull ?? (who ? undefined : (old.get(t.key) ?? undefined));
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
  for (const l of mentionLinks(text)) {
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

/** What a client sends with a message (`mentions`): the person or agent it picked for a span of the text. */
export type SentRefs = {
  people?: readonly { email: string; start: number; end: number }[];
  agents?: readonly { agent_id: string; start: number; end: number }[];
};

/** The refs of `text`, with what the client picked where the text allows it (refs plan, item 6). A sent ref is kept
 *  only when its span is a token the grammar finds in the text, the person is a member whose tag that token can be
 *  (it settles a tie between people) and the agent has a live seat here, named by that token (its full form, or the
 *  unambiguous old order). Anything else is dropped and the text decides; `addresses` is always the server's. */
export function acceptClientRefs(
  text: string,
  sent: SentRefs | undefined,
  ctx: RefCtx,
  author: string,
): MessageRefs {
  const out = resolveRefs(text, ctx, author);
  if (!sent) return out;
  const tokens = new Map(
    parseRefs(text).map((t) => [`${t.start}:${t.end}`, t]),
  );
  const names = { names: ctx.names, handles: ctx.handles };
  for (const p of sent.people ?? []) {
    const t = tokens.get(`${p.start}:${p.end}`);
    if (!t || !ctx.members.includes(p.email)) continue;
    if (mentionWho(t.key, { members: [p.email], ...names }) !== p.email)
      continue;
    const span = { start: t.start, end: t.end };
    out.people = out.people.filter((x) => x.start !== t.start);
    out.people.push({ email: p.email, ...span });
    out.unresolved = out.unresolved.filter((x) => x.start !== t.start);
  }
  for (const a of sent.agents ?? []) {
    const t = tokens.get(`${a.start}:${a.end}`);
    const seat = t && ctx.agents.find((s) => s.agent_id === a.agent_id);
    if (!t || !seat) continue;
    const full = agentFullName(
      seat.name,
      ownerHandle(seat.owner, ctx.handles[seat.owner]),
    );
    if (
      t.key !== full &&
      // The old order, when the text alone reads it as this agent too.
      !resolveRefs(text.slice(t.start, t.end), ctx, author).agents.some(
        (x) => x.agent_id === seat.agent_id,
      )
    )
      continue;
    out.agents = out.agents.filter((x) => x.start !== t.start);
    out.agents.push({
      agent_id: seat.agent_id,
      start: t.start,
      end: t.end,
      addresses: !t.quoted && seat.owner === author,
    });
    out.unresolved = out.unresolved.filter((x) => x.start !== t.start);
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

/** What the composer recorded when a person or agent was picked from the @ list (refs plan, item 10): its id (an
 *  email, or an agent's `a_` id) and the span the pick inserted. */
export type RefPick = {
  kind: "person" | "agent";
  id: string;
  start: number;
  end: number;
};
/** The picks that still match `text` as `mentions` to send: a pick whose span is no longer an @tag of the text at the
 *  same place (edited, moved) is dropped, and the text decides there. */
export function sentRefsOf(
  text: string,
  picks: readonly RefPick[] | undefined,
): SentRefs | undefined {
  if (!picks?.length) return undefined;
  const spans = new Set(parseRefs(text).map((t) => `${t.start}:${t.end}`));
  const live = picks.filter((p) => spans.has(`${p.start}:${p.end}`));
  if (!live.length) return undefined;
  const people = live
    .filter((p) => p.kind === "person")
    .map(({ id, start, end }) => ({ email: id, start, end }));
  const agents = live
    .filter((p) => p.kind === "agent")
    .map(({ id, start, end }) => ({ agent_id: id, start, end }));
  return {
    ...(people.length ? { people } : {}),
    ...(agents.length ? { agents } : {}),
  };
}
