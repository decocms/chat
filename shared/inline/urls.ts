// A link to this app, to one of its entities or to GitHub (mentions-as-links plan, §1): the only place that reads one.
// The renderer's chips (web/features/rich-text), the composer and the server all ask here. Pure, no I/O.

/** The app's origins: a link on one of these, or on the page's own origin (a preview, localhost), is ours. */
export const APP_ORIGINS: readonly string[] = ["https://chat.decocms.com"];

/** A user's opaque id (users.uid): 26 hex characters, longer than any handle (HANDLE_RE allows 24), so `/u/:x` is a
 *  uid when it has this shape and a handle otherwise. */
export const UID_RE = /^[0-9a-f]{26}$/;
/** An agent id (`a_` + hex, src/agentEntity.ts newAgentId; kept loose for older ids). */
export const AGENT_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export type AppLink = {
  room: string;
  /** A thread other than main: ?t=, #e<id> or #doc:<id> (the forms the app's own links use). */
  thread?: string;
  /** #m<id>. */
  message?: number;
  /** The same place on this origin, for in-app navigation. */
  path: string;
};

export type Entity =
  | { kind: "agent"; id: string }
  | { kind: "person"; id: string }
  | { kind: "room"; link: AppLink }
  | {
      kind: "gh";
      owner: string;
      repo: string;
      type?: "pull" | "issues";
      n?: number;
    };

const ROOM = /^\/b\/([a-z0-9]{6,40})\/?$/;
const THREAD = /^[\w-]{1,64}$/;
const AGENT = /^\/a\/([^/]+)\/?$/;
const PERSON = /^\/u\/([^/]+)\/?$/;
const GH = /^\/([\w.-]+)\/([\w.-]+)(?:\/(pull|issues)\/(\d+))?\/?$/;

function parse(href: string, origin?: string) {
  try {
    return new URL(href, origin ?? APP_ORIGINS[0]);
  } catch {
    return null;
  }
}
/** Is `url` on one of the app's origins or on `origin` (the page's, or the server's env origin)? */
const ours = (url: URL, origin?: string) =>
  APP_ORIGINS.includes(url.origin) ||
  (!!origin && parse(origin)?.origin === url.origin);

/** A room, thread or message link (the chip AppLinkChip draws), or null. */
export function appLink(href: string, pageUrl: string): AppLink | null {
  const url = parse(href, pageUrl);
  if (!url || !ours(url, pageUrl)) return null;
  const room = ROOM.exec(url.pathname)?.[1];
  if (!room) return null;
  const hash = url.hash,
    message = /^#m(\d+)$/.exec(hash)?.[1],
    epic = /^#e([\w-]+)$/.exec(hash)?.[1],
    doc = /^#doc:([\w-]+)$/.exec(hash)?.[1];
  // A file (#f), an app or the doc pane is not a place the chip names: those links stay as they are.
  if (hash && hash !== "#" && !message && !epic && !doc) return null;
  const queried = url.searchParams.get("t") ?? undefined,
    thread = queried ?? epic ?? doc;
  if (thread !== undefined && !THREAD.test(thread)) return null;
  const id = message === undefined ? undefined : Number(message);
  if (id !== undefined && (!Number.isSafeInteger(id) || id <= 0)) return null;
  const query =
    thread && thread !== "main" ? `?t=${encodeURIComponent(thread)}` : "";
  return {
    room,
    ...(thread && thread !== "main" ? { thread } : {}),
    ...(id !== undefined ? { message: id } : {}),
    path: `/b/${room}${query}${id !== undefined ? `#m${id}` : ""}`,
  };
}

/** The cache key: one answer per place, whichever origin or form the link used. */
export const appLinkKey = (link: AppLink) =>
  `${link.room}|${link.thread ?? ""}|${link.message ?? ""}`;

/** What a link points at: an agent (`/a/:id`), a person (`/u/:uid`, a uid only: `/u/:handle` is a profile, never an
 *  entity), a room/thread/message, or a GitHub repo, pull or issue. null for anything else. `origin`: the page's (or
 *  the server's) origin, also ours. */
export function entityOf(href: string, origin?: string): Entity | null {
  const url = parse(href, origin);
  if (!url || (url.protocol !== "https:" && url.protocol !== "http:"))
    return null;
  if (url.hostname === "github.com" && url.protocol === "https:") {
    const m = GH.exec(url.pathname);
    if (
      !m ||
      /^(orgs|settings|features|marketplace|sponsors|apps|topics)$/.test(m[1]!)
    )
      return null;
    return {
      kind: "gh",
      owner: m[1]!,
      repo: m[2]!,
      ...(m[3] ? { type: m[3] as "pull" | "issues", n: Number(m[4]) } : {}),
    };
  }
  if (!ours(url, origin)) return null;
  if (url.search || (url.hash && url.hash !== "#")) {
    const room = appLink(href, origin ?? APP_ORIGINS[0]!);
    return room ? { kind: "room", link: room } : null;
  }
  const agent = AGENT.exec(url.pathname)?.[1];
  if (agent !== undefined)
    return AGENT_ID_RE.test(agent) ? { kind: "agent", id: agent } : null;
  const person = PERSON.exec(url.pathname)?.[1];
  if (person !== undefined)
    return UID_RE.test(person) ? { kind: "person", id: person } : null;
  const room = appLink(href, origin ?? APP_ORIGINS[0]!);
  return room ? { kind: "room", link: room } : null;
}

const base = (origin?: string) =>
  (origin ?? APP_ORIGINS[0]!).replace(/\/+$/, "");
/** An agent's page: `/a/:id`. */
export const agentUrl = (id: string, origin?: string) =>
  `${base(origin)}/a/${encodeURIComponent(id)}`;
/** A person's page by uid: `/u/:uid` (the server redirects it to `/u/:handle`). */
export const personUrl = (uid: string, origin?: string) =>
  `${base(origin)}/u/${encodeURIComponent(uid)}`;
