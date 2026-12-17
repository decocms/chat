// The write side of mentions as links (mentions-as-links plan, PR 2): what the server stores for a message's text.
// One pure pass, before the insert and the broadcast, on add and on edit (an agent's edit too: the whole text again).
import { foldHandle } from "../mention";
import { channelBotId } from "../channelBot";
import { agentShownTag, agentTagOf, ownerHandle } from "../refs/format";
import { parseRefs } from "../refs/parse";
import { resolveTag } from "../refs/resolve";
import { link, mentionLinks } from "./mention";
import type { Names } from "./flatten";

/** The room as linkText reads it: its members (names, handles, uids) and its seated agents. */
export type LinkCtx = {
  members: readonly string[];
  names: Readonly<Record<string, string>>;
  handles: Readonly<Record<string, string>>;
  /** email → users.uid (a member with none is written as plain text). */
  uids: Readonly<Record<string, string>>;
  agents: readonly {
    agent_id: string;
    owner: string;
    name: string;
    /** Its earlier names in this room (agent_names): a tag with an old full form still links to it. */
    past?: readonly string[];
    /** Removed or not seated: links by its past and current full forms, but never by the author's short tag. */
    gone?: boolean;
  }[];
  /** The message's author: their own agent's short `@<agent>` links to it too. */
  author?: string;
  /** The origin new links are written with (the env's PUBLIC_ORIGIN); links on it are read too. */
  origin?: string;
};

/** `text` as stored: each plain `@tag` that names a seated agent (its full form) or a member is a link to its id;
 *  each mention link to a known id carries the current name as its label. Unknown tags stay plain, a link to an
 *  unknown or forged id stays as it is (an ordinary link to the reader), code is never touched, and
 *  linkText(linkText(x)) === linkText(x). */
export function linkText(text: string, ctx: LinkCtx): string {
  if (!text.includes("@")) return text;
  // Every full form to its agent: current names first (a live seat first), then past ones where no current one is.
  const byFull = new Map<string, (typeof ctx.agents)[number]>();
  const forms = (
    names: (a: (typeof ctx.agents)[number]) => readonly string[],
  ) => {
    for (const a of [...ctx.agents].sort((x, y) => +!!x.gone - +!!y.gone))
      for (const n of names(a)) {
        const key = agentTagOf(n, a.owner, ctx.handles);
        if (!byFull.has(key)) byFull.set(key, a);
      }
  };
  forms((a) => [a.name]);
  // A channel bot also by its own @handle (shared/refs/resolve.ts agentTags): a live one only, never by a past name.
  for (const a of ctx.agents) {
    const own = channelBotId(a.owner) && !a.gone ? foldHandle(a.name) : "";
    if (own && !byFull.has(own)) byFull.set(own, a);
  }
  forms((a) => a.past ?? []);
  // The author's own agents by their short name (current, then past): `@claude` from its human is that agent.
  const byShort = new Map<string, (typeof ctx.agents)[number]>();
  for (const pass of [
    (a: (typeof ctx.agents)[number]) => [a.name],
    (a: (typeof ctx.agents)[number]) => a.past ?? [],
  ])
    for (const a of ctx.agents)
      if (ctx.author && a.owner === ctx.author && !a.gone)
        for (const n of pass(a)) if (!byShort.has(n)) byShort.set(n, a);
  const byId = new Map(ctx.agents.map((a) => [a.agent_id, a]));
  const emailOf = new Map(
    Object.entries(ctx.uids).map(([email, uid]) => [uid, email]),
  );
  const people = {
    members: ctx.members,
    names: ctx.names,
    handles: ctx.handles,
  };
  const personTag = (email: string) =>
    `@${ownerHandle(email, ctx.handles[email])}`;
  // The label people read: a channel bot by its own @name (agentShownTag); the lookup above stays by full form.
  const agentTag = (a: { name: string; owner: string }) =>
    `@${agentShownTag(a.name, a.owner, ctx.handles)}`;
  type Edit = { start: number; end: number; with: string };
  const edits: Edit[] = [];
  const links = mentionLinks(text, ctx.origin);
  // Links already there: the current name as the label, the URL kept as written (its id is what counts).
  for (const l of links) {
    const a = l.kind === "agent" ? byId.get(l.id) : undefined;
    const email = l.kind === "person" ? emailOf.get(l.id) : undefined;
    const label = a
      ? agentTag(a)
      : email && ctx.members.includes(email)
        ? personTag(email)
        : undefined;
    if (label && label !== l.label)
      edits.push({
        start: l.start,
        end: l.end,
        with: link(l.kind, l.id, label).replace(/\]\(.*\)$/, `](${l.url})`),
      });
  }
  // Plain tags outside links, by the one rule (shared/refs/resolve.ts resolveTag): @room/@sala/@todos stay text, then
  // a member's @handle, an agent's full form or a bot's @handle, a member by a looser tier, and last the author's own
  // agent by its short name.
  for (const t of parseRefs(text)) {
    if (links.some((l) => t.start >= l.start && t.start < l.end)) continue;
    const hit = resolveTag(t.key, people, byFull);
    if (hit && "room" in hit) continue;
    const who = hit && "person" in hit ? hit.person : null;
    const uid = who ? ctx.uids[who] : undefined;
    const agent =
      hit && "agent" in hit ? hit.agent : who ? undefined : byShort.get(t.key);
    if (who && uid)
      edits.push({
        start: t.start,
        end: t.end,
        with: link("person", uid, personTag(who), ctx.origin),
      });
    else if (agent)
      edits.push({
        start: t.start,
        end: t.end,
        with: link("agent", agent.agent_id, agentTag(agent), ctx.origin),
      });
  }
  if (!edits.length) return text;
  edits.sort((x, y) => x.start - y.start);
  let out = "",
    at = 0;
  for (const e of edits) {
    out += text.slice(at, e.start) + e.with;
    at = e.end;
  }
  return out + text.slice(at);
}

/** The current name of each id in a room as linkText reads it (shared/inline/flatten.ts Names): an agent's full form
 *  (removed and sandbox agents too), a member's handle. */
export function namesOfCtx(ctx: LinkCtx): Names {
  const agents = new Map(ctx.agents.map((a) => [a.agent_id, a]));
  const emailOf = new Map(
    Object.entries(ctx.uids).map(([email, uid]) => [uid, email]),
  );
  return (kind, id) => {
    if (kind === "agent") {
      const a = agents.get(id);
      return a ? agentShownTag(a.name, a.owner, ctx.handles) : undefined;
    }
    const email = emailOf.get(id);
    return email ? ownerHandle(email, ctx.handles[email]) : undefined;
  };
}
