import { foldHandle, mentionWho } from "../../../shared/mention";
import { AGENT_HANDLE } from "../../../shared/agentNames";
import { decodeHTML } from "entities";
import type { Attachment } from "../../../shared/room";
import type { LinkTarget, RichContext, RichNode } from "./types";
import { collectRoomFiles, roomFileFingerprint } from "./roomFiles";
import { appLink } from "./appLinks";
const protocols = new Set(
  "http: https: ftp: ftps: mailto: tel: callto: sms: cid: xmpp:".split(" "),
);
/** Entity decoding precedes URL normalization; neither raw attributes nor a permissive custom scheme reach the DOM. */
export function safeUrl(value: string, pageUrl: string): string | null {
  const decoded = decodeHTML(value).trim();
  try {
    const url = new URL(decoded, pageUrl);
    return protocols.has(url.protocol) ? decoded : null;
  } catch {
    return null;
  }
}
export function knownFiles(context: RichContext): readonly Attachment[] {
  return (
    context.fileIndex?.read(context.room)?.files ??
    collectRoomFiles(context.room)
  );
}
export const knownFileFingerprint = (context: RichContext) =>
  context.fileIndex?.read(context.room)?.fingerprint ??
  roomFileFingerprint(collectRoomFiles(context.room));
export function fileTarget(
  href: string,
  label: string,
  context: RichContext,
): Extract<LinkTarget, { kind: "file" }> | null {
  const base = new URL(context.pageUrl),
    url = new URL(href, base);
  if (url.origin !== base.origin) return null;
  // The file's address, or the room's address with the file open (`/b/<room>#f<id>`, what the address bar shows
  // while the dialog is open): both open the dialog (Gimenes #5689).
  const api = /^\/api\/books\/([0-9a-f]+)\/files\/([0-9a-f]+)$/.exec(
      url.pathname,
    ),
    page = /^\/b\/([0-9a-f]+)\/?$/.exec(url.pathname),
    open = /^#f([0-9a-f]+)$/.exec(url.hash);
  const [roomId, id] = api
    ? [api[1]!, api[2]!]
    : page && open
      ? [page[1]!, open[1]!]
      : [null, null];
  if (!roomId || !id || roomId !== context.room.id) return null;
  const files = knownFiles(context),
    file = files.find((f) => f.id === id);
  const name =
    file?.name ||
    (label && !/^https?:\/\//.test(label)
      ? label
      : (context.fileLabel ?? "arquivo"));
  const versions = file
    ? files.filter((f) => f.name === file.name).sort((a, b) => b.ts - a.ts)
    : [];
  return {
    kind: "file",
    href: `${url.pathname}${url.search}${url.hash}`,
    file: { roomId, id, name, type: file?.type },
    attachment: file,
    version:
      versions.length > 1
        ? versions.length - versions.findIndex((f) => f.id === id)
        : undefined,
  };
}
export function linkTarget(
  value: string,
  label: string,
  context: RichContext,
  localIds: ReadonlyMap<string, string> = new Map(),
): LinkTarget | null {
  const href = safeUrl(value, context.pageUrl);
  if (href === null) return null;
  if (href.startsWith("#") && localIds.has(href.slice(1)))
    return {
      kind: "url",
      href: `#${localIds.get(href.slice(1))}`,
      external: false,
    };
  const message = /^#m(\d+)$/.exec(href);
  if (
    message &&
    Number.isSafeInteger(Number(message[1])) &&
    Number(message[1]) >= 0
  )
    return { kind: "message", id: Number(message[1]), href };
  const epic = /^#e([\w-]+)$/.exec(href);
  if (epic) return { kind: "thread", id: epic[1], href };
  if (/^#doc[\w:-]*$/.test(href))
    return { kind: "document", id: href.split(":")[1], href };
  const file = fileTarget(href, label, context);
  if (file) return file;
  const app = appLink(href, context.pageUrl);
  if (app)
    return {
      kind: "app",
      href,
      link: app,
      chip: !label || label === href || label === decodeHTML(value).trim(),
    };
  const gh =
    /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)(?:\/(pull|issues|commit)\/(\w+))?\/?(?:[?#].*)?$/.exec(
      href,
    );
  if (
    gh &&
    !/^(orgs|settings|features|marketplace|sponsors|apps|topics)$/.test(gh[1])
  ) {
    const display =
      gh[3] === "commit"
        ? `${gh[1]}/${gh[2]}@${gh[4].slice(0, 7)}`
        : gh[3]
          ? `${gh[1]}/${gh[2]} #${gh[4]}`
          : `${gh[1]}/${gh[2]}`;
    return {
      kind: "github",
      href,
      label:
        !label || label === href || /^https?:\/\//.test(label) ? display : "",
    };
  }
  return { kind: "url", href, external: true };
}
export function mentionTarget(
  handle: string,
  context: RichContext,
): string | null {
  const folded = foldHandle(handle);
  if (folded === "vibe" || folded === "ai") return "ai";
  return mentionWho(handle, {
    members: context.room.members,
    names: { ...context.names, ...context.room.names },
    handles: context.room.handles,
  });
}
/** The agent an @tag in a person's message names, or null: one of the author's agents the room knows (`claude`, `codex-2`,
 *  `reviewer`). Names are per person, so it is
 *  always the author's agent (src/agentNames.ts). `tag` is what the mention covers: a trailing `.` or `-` stays text. */
export function agentMentionTarget(
  handle: string,
  author: RichContext["author"],
): { tag: string; name: string; generic: boolean } | null {
  if (!author) return null;
  const tag = handle.replace(/[._-]+$/, "");
  const key = tag.toLowerCase();
  if (!key) return null;
  // Only an agent the author has: a short name never names another person's agent (Gimenes: `@claude` from someone
  // with no claude here is no one's), as the server's resolveRefs reads it.
  const known = author.agents?.find((name) => name.toLowerCase() === key);
  return known ? { tag, name: known, generic: AGENT_HANDLE.test(key) } : null;
}
/** What an agent's chip reads: `@claude` to its owner, and to everyone else the name its messages are signed with
 *  (messageAuthor): "Gimenes's claude", "claude de Gimenes". */
export function agentMentionLabel(
  node: Extract<RichNode, { kind: "agent-mention" }>,
  t: (text: string, vars?: Record<string, string | number>) => string,
): string {
  return node.yours
    ? node.text
    : t("{via} de {who}", { via: node.name, who: node.ownerName });
}
