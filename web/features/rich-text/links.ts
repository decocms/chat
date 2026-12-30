import { chatMoment, deviceLocale } from "../chat/time";
import { foldHandle, mentionWho } from "../../../shared/mention";
import { ROOM_TAGS } from "../../../shared/refs/resolve";
import { decodeHTML } from "entities";
import type { Attachment, Room } from "../../../shared/room";
import type { LinkTarget, RichContext, RichNode } from "./types";
import { collectRoomFiles, roomFileFingerprint } from "./roomFiles";
import { appLink } from "../../../shared/inline/urls";
import { flatText } from "../../../shared/inline/flatten";
import { WEBHOOK_KIND } from "../../../shared/webhookBot";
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
  if (epic)
    return (
      threadChip(epic[1]!, context) ?? { kind: "thread", id: epic[1], href }
    );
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
      // A thread is its chip whatever the label says (the desktop's chat-desktop#124): the agent's `[title](url)`
      // reads like the composer's `#` pick. A room or a message keeps its label unless the label is the URL.
      chip:
        (app.thread !== undefined && app.message === undefined) ||
        !label ||
        label === href ||
        label === decodeHTML(value).trim(),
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
/** `#e<id>` of a thread of the open room as that thread's chip (`/b/<room>?t=<id>`, what the composer's `#` picker
 *  writes): an agent writes `#e<id>` or `[title](#e<id>)` (start_thread's `link`), and both read like the pick, under
 *  the thread's real title. A thread the room doesn't have: null (the caller keeps its plain thread link). */
export function threadChip(
  id: string,
  context: RichContext,
): Extract<LinkTarget, { kind: "app" }> | null {
  if (!context.room.epics.some((epic) => epic.id === id)) return null;
  const href = new URL(
      `/b/${encodeURIComponent(context.room.id)}?t=${encodeURIComponent(id)}`,
      context.pageUrl,
    ).href,
    link = appLink(href, context.pageUrl);
  return link?.thread === id ? { kind: "app", href, link, chip: true } : null;
}
const HINT_TEXT_MAX = 120;
/** The tooltip of a link to a message of the open room: who wrote it and the start of its text. Undefined when the
 *  message is not in the loaded room (no request is made for it) or was deleted. */
export function messageHint(
  room: Pick<Room, "messages" | "names" | "handles"> | null | undefined,
  id: number,
  t: (text: string, vars?: Record<string, string | number>) => string,
): string | undefined {
  const message = room?.messages.find((m) => m.id === id);
  if (!room || !message || message.deleted) return undefined;
  const person =
    room.names?.[message.author] ||
    room.handles?.[message.author] ||
    message.author.split("@")[0]!;
  const who =
    message.author === "ai"
      ? "chat"
      : message.agent_kind === WEBHOOK_KIND
        ? // A webhook's own name: its bot's address is not a person.
          message.agent_name || t("Webhook")
        : message.kind === "agent"
          ? t("{via} de {who}", {
              via: message.agent_name || message.via || "agent",
              who: person,
            })
          : person;
  const said = (
    flatText(message.text, null, undefined, (ms) =>
      chatMoment(deviceLocale(), ms),
    ) ?? ""
  )
    .replace(/\s+/g, " ")
    .trim();
  return said
    ? `${who}: ${said.slice(0, HINT_TEXT_MAX)}${said.length > HINT_TEXT_MAX ? "…" : ""}`
    : who;
}
export function mentionTarget(
  handle: string,
  context: RichContext,
): string | null {
  const folded = foldHandle(handle);
  if (folded === "vibe" || folded === "ai") return "ai";
  // @room, @sala, @todos call the room: never a person whose @handle is one of them.
  if (ROOM_TAGS.has(folded)) return null;
  return mentionWho(handle, {
    members: context.room.members,
    names: { ...context.names, ...context.room.names },
    handles: context.room.handles,
  });
}
/** What an agent's chip reads: `@claude` to its owner, and to everyone else the name its messages are signed with
 *  (messageAuthor): "Gimenes's claude", "claude de Gimenes". */
export function agentMentionLabel(
  node: Extract<RichNode, { kind: "agent-mention" }>,
  t: (text: string, vars?: Record<string, string | number>) => string,
): string {
  void t;
  // Always its full form, `@<handle>-<agent>`, the same as the composer (Gimenes: no short aliases).
  return node.text;
}
