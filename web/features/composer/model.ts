import { mentionHandle, mentionWho } from "../../../shared/mention";
import {
  agentShownTag,
  agentTagOf,
  mentionTags,
  openMention,
  parseRefs,
} from "../../../shared/refs";
import {
  MESSAGE_TEXT_LIMIT,
  maxBytes,
  uploadType,
} from "../../../shared/composition";
import { flatLength } from "../../../shared/inline/flatten";
import { EMOJI } from "../../../shared/emoji";
import type { Attachment, Message, Room } from "../../../shared/room";
import type {
  ComposerAgent,
  ComposerColleague,
  ComposerQuote,
  ComposerRoom,
} from "./types";
import { isDmId } from "../../../shared/dm";
import { failureText } from "../snackbar/model";
import type { FieldLink } from "./fieldTokens";
import { appLink, type AppLink } from "../../../shared/inline/urls";
import {
  link as mentionLink,
  mentionLinks,
} from "../../../shared/inline/mention";
import { ownerHandle } from "../../../shared/refs/format";
import { CHANNEL_KIND } from "../../../shared/channelBot";
import type { LinkResolution } from "../../../shared/schemas";
import { CALL_THREAD } from "../../../shared/call";
import { roomApps } from "../apps/model";
import { collectRoomFiles } from "../rich-text/roomFiles";
export const AUDIO_EXT: Readonly<Record<string, string>> = {
  m4a: "audio/x-m4a",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  aac: "audio/aac",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  opus: "audio/ogg",
  webm: "audio/webm",
  flac: "audio/flac",
};
/** The name of the file a long text goes as (Cecilia, approved by Rafael): like Discord's message.txt. The composer
 *  passes it through `t()`, so it is `message.md` in English. */
export const LONG_MESSAGE_FILE = "mensagem.md";
/** A text longer than the room takes (MESSAGE_TEXT_LIMIT, counted as people read it) goes as a .md file. */
export const goesAsFile = (text: string) =>
  flatLength(text) > MESSAGE_TEXT_LIMIT;
export const mediaType = (value: string) =>
  value.split(";")[0].trim().toLowerCase();
export function normalizeFile(input: File, now = Date.now()): File {
  let file = input;
  const extension = (/\.(\w+)$/.exec(file.name)?.[1] || "").toLowerCase();
  let type = mediaType(file.type);
  if (!type && /\.html?$/i.test(file.name)) type = "text/html";
  if (!type && extension === "md") type = "text/markdown";
  if (extension === "txt") type = "text/plain";
  if (extension === "csv") type = "text/csv";
  if (
    AUDIO_EXT[extension] &&
    !type.startsWith("audio/") &&
    !type.startsWith("video/")
  )
    type = AUDIO_EXT[extension];
  type = uploadType(type, file.name); // any file: other text as text/plain, the rest a download
  const name =
    !file.name || file.name === "image.png"
      ? `print-${new Date(now).toISOString().slice(0, 16).replace(/[:T]/g, "-")}.png`
      : file.name;
  if (type !== file.type || name !== file.name)
    // A Blob part avoids older Bun retaining the original File's name.
    file = new File([file.slice()], name, { type });
  return file;
}
export const fileIssue = (file: File) =>
  file.size > maxBytes(mediaType(file.type))
    ? "size"
    : file.size === 0
      ? "empty"
      : null;
export const fold = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9._-]/g, "");
/** Lowercase with accents stripped, spaces and punctuation kept: the words of a name stay apart. */
const loose = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
/** Without `.`, `_` and `-`: `@anaclaude` finds `@ana-claude`. */
const compact = (value: string) => value.replace(/[._-]/g, "");
/** `query` at the start of a word of `text`: at its start or after a character that is not `a-z` or `0-9` (ASCII
 *  only, so a letter that NFD does not decompose, like `ø`, also starts a word: `ren` is a word start in "Søren"). */
function wordStart(text: string, query: string) {
  const value = loose(text);
  for (
    let at = value.indexOf(query);
    at >= 0;
    at = value.indexOf(query, at + 1)
  )
    if (at === 0 || !/[a-z0-9]/.test(value[at - 1]!)) return true;
  return false;
}
/** A substring match needs at least this many typed characters, not counting `.`, `_` and `-`; one character matches
 *  only at a start (`@a-` is one character). */
export const MENTION_SUBSTRING_MIN = 2;
/** How well a typed @partial names a row of the @ list (lower is better), or null if it does not. This is the one
 *  rule of the @ list on every client: here, and its mirrors in chat-desktop (`src/composer.rs`), chat-ios and
 *  chat-android. Change them together.
 *  0 the exact @handle;
 *  1 the start of the @handle;
 *  2 the start of a word of the name;
 *  3 the start of the email before the @, or of a word of it or of the @handle (`claude` in `jdoe-claude`);
 *  4 anywhere in the @handle, the name or the email before the @, only from MENTION_SUBSTRING_MIN typed characters.
 *  Case and accents never count, and `.`, `_` and `-` in a handle are optional (`@jdoeclaude`). The name is the
 *  row's label (a person's full name, an agent's "owner · agent", "todos na sala" for @room) and an agent's own
 *  name. The email's domain never counts, so a company's domain does not match all of its people.
 *  What is typed is folded (lowercase, NFD, U+0300-U+036F removed, then only `a-z0-9._-` kept): a letter that NFD does
 *  not decompose (`ø`, `ł`, `ß`, Cyrillic, CJK) is dropped. Nothing typed ranks every row 0; typed text that folds to
 *  nothing (`@李`) matches no row.
 *  Rows that rank the same keep the list's order (mentionPicks): the room's people as the room lists them (without
 *  you), your agents, other people's agents, @room, then the colleagues outside the room as `/api/me` sends them
 *  (by name). The first 8 rows show. */
export function mentionRank(
  typed: string,
  row: { handle: string; label: string; email: string; name?: string },
): number | null {
  const query = fold(typed);
  if (!query) return typed.trim() ? null : 0;
  const handle = fold(row.handle),
    tight = compact(query) || query,
    names = [row.label, row.name ?? ""].filter(Boolean),
    local = (row.email.split("@")[0] ?? "").toLowerCase();
  if (handle === query || compact(handle) === tight) return 0;
  if (handle.startsWith(query) || compact(handle).startsWith(tight)) return 1;
  if (names.some((name) => wordStart(name, query))) return 2;
  if ([handle, local].some((text) => wordStart(text, query))) return 3;
  if (
    compact(query).length >= MENTION_SUBSTRING_MIN &&
    (compact(handle).includes(tight) ||
      fold(local).includes(query) ||
      names.some((name) => fold(name).includes(query)))
  )
    return 4;
  return null;
}
/** The rows `query` names with their mentionRank, in the rows' order. Your own agents stay above other people's
 *  agents: another person's agent never ranks better than the worst of your agents that match, and your agents come
 *  first in `rows`, so a tie keeps them first. */
function scored<
  T extends {
    handle: string;
    label: string;
    email: string;
    name?: string;
    agent: boolean;
  },
>(rows: T[], query: string, me = ""): { row: T; rank: number }[] {
  const hits = rows
    .map((row) => ({ row, rank: mentionRank(query, row) }))
    .filter((hit): hit is { row: T; rank: number } => hit.rank !== null);
  const own = hits.filter((hit) => hit.row.agent && hit.row.email === me);
  const floor = Math.max(0, ...own.map((hit) => hit.rank));
  for (const hit of hits)
    if (hit.row.agent && hit.row.email !== me)
      hit.rank = Math.max(hit.rank, floor);
  return hits;
}
export function mentionPicks(
  text: string,
  caret: number,
  room: Room,
  names: Readonly<Record<string, string>> = {},
  agents: readonly ComposerAgent[] = [],
  colleagues: readonly ComposerColleague[] = [],
) {
  const before = text.slice(0, caret),
    match = openMention(before);
  if (!match) return null;
  // What was typed, folded again by mentionRank: text that folds to nothing matches no row (not every row).
  const typed = match[2],
    query = fold(typed);
  const tagPeople = {
    members: room.members,
    names: { ...names, ...room.names },
    handles: room.handles,
  };
  // Each person by name with their @handle (two Rafaels are two rows): picking inserts the tag that reaches only them.
  const people = room.members
    .filter((email) => email !== room.me)
    .map((email) => ({
      email,
      handle: mentionHandle(email, tagPeople),
      label: room.names?.[email] || names[email] || email.split("@")[0],
      agent: false,
      kind: undefined as string | undefined,
      invite: false,
      agent_id: undefined as string | undefined,
      name: undefined as string | undefined,
    }));
  // Every agent by its full form, `@<handle>-<agent>`, yours too (Gimenes: no short aliases). Another person's one
  // (it needs its id) notifies them and never wakes it. Found by the person's handle and name and by the agent's name.
  // Yours first (the callers list them first too), then other people's: the sort below keeps that order.
  for (const agent of [
    ...agents.filter((agent) => agent.email === room.me),
    ...agents.filter((agent) => agent.email !== room.me),
  ]) {
    const mine = agent.email === room.me;
    if (typeof agent.name !== "string" || !agent.name.trim()) continue;
    if (!mine && !agent.agent_id) continue;
    // The server's tag for it (RosterAgent.handle); else a channel bot by its own @handle, an agent by its full form.
    // The pick links its id.
    const bot = agent.kind === CHANNEL_KIND;
    const handle =
      agent.handle ??
      (bot
        ? fold(agent.name)
        : agentTagOf(agent.name, agent.email, room.handles ?? {}));
    if (!handle) continue;
    // One row per agent tag. A person and a bot with one tag (old data, before the one-off rename of src/handles.ts)
    // both stay: each pick links its own id, and hiding the bot would leave no way to call it.
    if (people.some((p) => p.agent && p.handle === handle)) continue;
    people.push({
      email: agent.email,
      handle,
      label: bot
        ? "Bot"
        : mine
          ? agent.sandbox === false
            ? "seu agent nesta sala"
            : "seu agent no sandbox"
          : `${room.names?.[agent.email] || names[agent.email] || agent.email.split("@")[0]} · ${agent.name}`,
      agent: true,
      kind: agent.kind,
      invite: false,
      agent_id: agent.agent_id,
      name: agent.name,
    });
  }
  // @room calls everyone in the room (the server reads @sala/@todos the same way).
  people.push({
    email: "",
    handle: "room",
    label: "todos na sala",
    agent: false,
    kind: undefined,
    invite: false,
    agent_id: undefined,
    name: undefined,
  });
  const here = scored(people, typed, room.me);
  // As you type, people of your company who are not here yet, marked "Convidar": the send lets them in (or invites
  // them) and the mention reaches them (src/mentionInvite.ts). Never in a DM. Found by their @handle too.
  const outside =
    query && !isDmId(room.id)
      ? scored(
          colleagues
            .filter(
              (person) =>
                person.email !== room.me &&
                !room.members.includes(person.email),
            )
            .map((person) => {
              const label = person.name || person.email.split("@")[0];
              return {
                email: person.email,
                handle: mentionHandle(person.email, {
                  members: [...room.members, person.email],
                  names: { ...tagPeople.names, [person.email]: label },
                  handles: person.handle
                    ? { ...room.handles, [person.email]: person.handle }
                    : room.handles,
                }),
                label,
                agent: false,
                kind: undefined,
                invite: true,
                agent_id: undefined,
                name: undefined,
              };
            }),
          typed,
        )
      : [];
  // Best match first across both lists; a tie keeps the room's people (in the room's order) before the others.
  return {
    start: before.length - match[2].length - 1,
    items: [...here, ...outside]
      .sort((a, b) => a.rank - b.rank)
      .map((hit) => hit.row)
      .slice(0, 8),
  };
}
/** The emails to send with a message (`invite`): the people picked with "Convidar" whose @handle is still in the
 *  text and who are still not in the room. */
export function mentionInvitesIn(
  text: string,
  picked: ReadonlyMap<string, string>,
  room: Room,
) {
  const tags = new Set(mentionTags(text).map((tag) => fold(tag)));
  return [
    ...new Set(
      [...picked]
        .filter(
          ([handle, email]) =>
            tags.has(handle) && !room.members.includes(email),
        )
        .map(([, email]) => email),
    ),
  ];
}
/** Whether `@handle` reaches someone in this room: @chat/@ai, @room/@sala/@todos, or a member by
 *  first name, email local part or its first token (the server's and the sent message's rule). */
export function knownMention(
  handle: string,
  room: Room,
  names: Readonly<Record<string, string>> = {},
) {
  const key = fold(handle);
  if (!key) return false;
  if (["chat", "ai", "room", "sala", "todos"].includes(key)) return true;
  return (
    mentionWho(key, {
      members: room.members,
      names: { ...names, ...room.names },
      handles: room.handles,
    }) !== null
  );
}
/** Where the known @mentions sit in a draft: [start (the @), end) pairs, the same rule that
 *  highlights them in a sent message (`(^|[\s(])@handle`), kept only when `known` names someone. */
export function mentionSpans(
  text: string,
  known: (handle: string) => boolean,
): [number, number][] {
  const out: [number, number][] = [];
  if (!text.includes("@")) return out;
  for (const token of parseRefs(text)) {
    if (!known(token.raw)) continue;
    out.push([token.start, token.end]);
  }
  return out;
}
/** The draft split into plain runs and mentions, for the highlight layer behind the field. */
export function mentionSegments(
  text: string,
  known: (handle: string) => boolean,
) {
  const out: { text: string; mention: boolean }[] = [];
  let at = 0;
  for (const [start, end] of mentionSpans(text, known)) {
    if (start > at) out.push({ text: text.slice(at, start), mention: false });
    out.push({ text: text.slice(start, end), mention: true });
    at = end;
  }
  if (at < text.length) out.push({ text: text.slice(at), mention: false });
  return out;
}
/** A key on a collapsed caret next to a mention treats it as one unit:
 *  Backspace/Delete select the whole mention (the browser's own delete then removes it, so undo
 *  works), ←/→ jump over it. `typing` = the caret sits right where the person just typed: a
 *  mention typed by hand still loses one letter per Backspace, so fixing a typo isn't a surprise. */
export function mentionKey(
  text: string,
  caret: number,
  key: string,
  known: (handle: string) => boolean,
  typing = false,
): { select: [number, number] } | { move: number } | null {
  if (!["Backspace", "Delete", "ArrowLeft", "ArrowRight"].includes(key))
    return null;
  const spans = mentionSpans(text, known);
  const ending = spans.find(([, end]) => end === caret),
    starting = spans.find(([start]) => start === caret);
  if (key === "Backspace" && ending && !typing) return { select: ending };
  if (key === "Delete" && starting) return { select: starting };
  if (key === "ArrowLeft" && ending && !typing) return { move: ending[0] };
  if (key === "ArrowRight" && starting) return { move: starting[1] };
  return null;
}
export function insertAt(
  text: string,
  start: number,
  end: number,
  value: string,
) {
  return {
    text: text.slice(0, start) + value + text.slice(end),
    caret: start + value.length,
  };
}
/** The box after a click on an agent's option (Viktor #7074): the option replaces only the option that the box put
 *  there before (`previous`, at the start), never the text that the person typed. Typed text stays after a blank
 *  line. An empty `next` ("Outro…") removes the old option and keeps the typed text. */
export function withChoice(current: string, previous: string, next: string) {
  const typed =
    previous && current.startsWith(previous)
      ? current.slice(previous.length).replace(/^\n+/, "")
      : current;
  if (!next) return typed;
  return /\S/.test(typed) ? `${next}\n\n${typed}` : next;
}
/** A screen with touch only (a phone, a tablet with no mouse or trackpad). */
export function touchOnly(media: (query: string) => boolean) {
  return media("(pointer: coarse)") && !media("(any-pointer: fine)");
}
/** Enter sends on a computer (Shift+Enter is a new line). On a touch-only screen, Enter is a new line and the send
 *  button sends (Gimenes #7079): the phone keyboard has no Shift+Enter. */
export function enterSends(
  event: Pick<KeyboardEvent, "key" | "shiftKey" | "isComposing">,
  touch: boolean,
) {
  return (
    event.key === "Enter" && !event.shiftKey && !event.isComposing && !touch
  );
}
/** Slack-style `:sho` before the caret (2+ letters, after a space or the start, not closed with
 *  a second `:`): the emoji whose :shortcode: matches, names that start with it first, one row per emoji. */
export function emojiTyped(text: string, caret: number) {
  const match = /(^|[\s(])(:([a-z0-9_+-]{2,40}))$/.exec(
    text.slice(0, caret).toLowerCase(),
  );
  if (!match) return null;
  const query = match[3],
    seen = new Set<string>(),
    items: { emoji: string; name: string }[] = [];
  const table: Readonly<Record<string, string>> = EMOJI;
  const names = Object.keys(table).filter((name) => name.includes(query));
  names.sort(
    (a, b) =>
      Number(!a.startsWith(query)) - Number(!b.startsWith(query)) ||
      a.length - b.length,
  );
  for (const name of names) {
    const emoji = table[name];
    if (seen.has(emoji)) continue;
    seen.add(emoji);
    items.push({ emoji, name });
    if (items.length === 8) break;
  }
  return items.length ? { start: caret - match[2].length, items } : null;
}
export const quoteSnippet = (message: Message) =>
  (
    message.text ||
    message.files?.map((file) => file.name).join(", ") ||
    (message.poll ? "votação" : "")
  )
    .replace(/\*\*|`|^[#>]+ ?/gm, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
export type MessageSnapshot = {
  text: string;
  fileIds: string[];
  replyId?: number;
  baseline: number;
  revision: number;
  /** The send's random id (msg client_id): the same on a resend of the same draft. */
  clientId?: string;
};
/** What a send says: its text, reply and files. Two sends with the same key are the same message. */
export const payloadKey = (p: {
  text: string;
  replyId?: number;
  fileIds: readonly string[];
}) => JSON.stringify([p.text, p.replyId ?? null, p.fileIds.slice().sort()]);
/** The room's copy of a send: by its client_id first (it holds even when the room answered a resend with the first
 *  message, older than the baseline, or moved it); else, for a message without one (an older server), by content. */
export function matchingMessage(
  room: Room,
  thread: string,
  snapshot: MessageSnapshot,
): Message | undefined {
  const byId = snapshot.clientId
    ? room.messages.find(
        (message) =>
          message.client_id === snapshot.clientId &&
          message.author === room.me &&
          message.kind !== "agent",
      )
    : undefined;
  if (byId) return byId;
  const key = payloadKey(snapshot);
  return room.messages.find(
    (message) =>
      !message.client_id &&
      message.id > snapshot.baseline &&
      message.author === room.me &&
      message.kind !== "agent" &&
      message.tag !== "fire" &&
      message.thread === thread &&
      payloadKey({
        text: message.text,
        replyId: message.reply_to || undefined,
        fileIds: (message.files || []).map((file) => file.id),
      }) === key,
  );
}
export const maxMessageId = (room: Room) =>
  [room.messages, room.origins || []].reduce(
    (max, rows) =>
      rows.reduce((value, message) => Math.max(value, message.id), max),
    0,
  );
export type PendingAttachment = {
  id: number;
  name: string;
  type: string;
  size: number;
  file?: File;
  meta?: Attachment;
  phase: "queued" | "uploading" | "ready" | "error";
  error?: string;
};
/** Nothing under the composer (warnings pass 2): what the person must change (a file, a reply, a secret) is the room's
 *  snackbar (ComposerForm.svelte), a send that failed stays in the thread as "Não enviada", and no connection is the
 *  snackbar's own line. */
export const composerLine = (error: string) => !!error && error !== "offline";
export function composerError(
  error: string,
  t: (text: string, vars?: Record<string, string | number>) => string,
): string {
  if (error === "timeout") return t("Arquivo não enviado.");
  if (error === "account-changed") return t("Selecione o arquivo de novo.");
  if (error === "forbidden") return t("Você não tem acesso a esta sala.");
  if (error === "attachments-limit") return t("Até 10 arquivos por mensagem.");
  if (error === "attachments-pending")
    return t("Aguarde os anexos terminarem.");
  if (error === "reply-missing") return t("Essa mensagem não existe mais.");
  if (error === "draft-limit")
    return t("Muitos rascunhos. Envie ou descarte um.");
  if (error === "empty message") return t("A mensagem está vazia.");
  // Never the kind of secret on screen (warnings pass 2, C19).
  if (error.startsWith("blocked:")) return t("Segredos não entram na sala.");
  if (error.startsWith("file-size:")) return t("Arquivo grande demais.");
  if (error.startsWith("file-empty:")) return t("Arquivo vazio.");
  // Never the server's or the exception's text (the warnings standard): the code's or refusal's line, "too many", else
  // the action's (snackbar/errors.ts).
  return t(failureText(error, "Não deu para enviar."));
}
export const MAX_COMPOSER_QUOTES = 8;
/** The text of the message: each quote, then what the person typed, with a blank line between them. */
export const composedText = (s: {
  text: string;
  quotes: readonly ComposerQuote[];
}) =>
  [...s.quotes.map((quote) => quote.text.trim()), s.text.trim()]
    .filter(Boolean)
    .join("\n\n");
/** `#par` in the draft suggests rooms you are in (not DMs), then this room's open threads (`room › thread`), like
 *  Discord's channels. Picking writes the room's link (roomReference). */
export function roomPicks(
  text: string,
  caret: number,
  rooms: readonly ComposerRoom[],
  room: Pick<Room, "id" | "book" | "epics">,
  origin: string,
) {
  const match = /(^|[\s(])#([\p{L}\p{N}._-]*)$/u.exec(text.slice(0, caret));
  if (!match) return null;
  const query = fold(match[2]);
  const matches = (title: string) => !query || fold(title).includes(query);
  const here = rooms.find((item) => item.id === room.id);
  const roomTitle = here?.title || room.book.title;
  const items: RoomPick[] = rooms
    .filter((item) => matches(item.title))
    .slice(0, 8)
    .map((item) => ({
      kind: "room",
      id: item.id,
      title: item.title,
      icon: item.icon,
      url: `${origin}/b/${item.id}`,
    }));
  for (const epic of room.epics) {
    if (items.length >= 12) break;
    if (epic.done || !epic.title.trim() || !matches(epic.title)) continue;
    items.push({
      kind: "thread",
      id: epic.id,
      title: epic.title,
      room: roomTitle,
      icon: here?.icon ?? 0,
      url: `${origin}/b/${room.id}?t=${encodeURIComponent(epic.id)}`,
    });
  }
  return items.length ? { start: caret - match[2].length - 1, items } : null;
}
/** `[[ven` in the draft suggests the room's apps (apps/<name>.html), then its files, newest first (Gui, PR #1687).
 *  An app writes `[[app:room/<name>]]` (a message line that draws the app, chat/messageApps.ts); a file writes the
 *  file's room link (`/b/<room>#f<id>`), which the chat already draws as the file's chip (rich-text/links.ts fileTarget). */
export function itemPicks(
  text: string,
  caret: number,
  room: Room,
  origin: string,
) {
  const match = /(^|\s)\[\[([^\s[\]]*)$/u.exec(text.slice(0, caret));
  if (!match) return null;
  const query = fold(match[2]);
  const matches = (name: string) => !query || fold(name).includes(query);
  const items: ItemPick[] = roomApps(room)
    .filter((app) => matches(app.tool))
    .slice(0, 6)
    .map((app) => ({ kind: "app", id: app.file.id, name: app.tool }));
  // The newest version of each name; the app pages are listed above as apps.
  const newest = new Map<string, Attachment>();
  for (const file of collectRoomFiles(room))
    if (
      !/^apps\/[\w.-]+\.html$/i.test(file.name) &&
      file.ts >= (newest.get(file.name)?.ts ?? -1)
    )
      newest.set(file.name, file);
  for (const file of [...newest.values()].sort((a, b) => b.ts - a.ts)) {
    if (items.length >= 12) break;
    if (matches(file.name))
      items.push({
        kind: "file",
        id: file.id,
        name: file.name,
        url: `${origin}/b/${room.id}#f${file.id}`,
      });
  }
  return items.length ? { start: caret - match[2].length - 2, items } : null;
}
export type ItemPick =
  | { kind: "app"; id: string; name: string }
  | { kind: "file"; id: string; name: string; url: string };
/** What a pick from the `[[` list writes. An app's marker draws only on a line of its own, so it gets one. */
export function itemReference(pick: ItemPick, before: string) {
  if (pick.kind === "file") return `${pick.url} `;
  const line = before.slice(before.lastIndexOf("\n") + 1);
  return `${line.trim() ? "\n" : ""}[[app:room/${pick.name}]]\n`;
}
export type RoomPick =
  | {
      kind: "room";
      id: string;
      title: string;
      icon: number;
      url: string;
    }
  | {
      kind: "thread";
      id: string;
      title: string;
      /** The room the thread is in (this one), shown before it. */
      room: string;
      icon: number;
      url: string;
    };
/** The text a picked room or thread writes into the draft: its plain link. The chat already draws a link to this app
 *  as its chip (rich-text/AppLinkChip: the room's mark and name, or "Sala sem acesso" for someone who can't see it), and
 *  an agent reading the plain text gets the room id (and the thread id). */
export function roomReference(pick: RoomPick) {
  switch (pick.kind) {
    case "room":
    case "thread":
      return pick.url;
    default: {
      const unreachable: never = pick;
      return unreachable;
    }
  }
}
/** The app links in a text (a room, a DM, a thread, a message, on this origin or the app's), where they are. */
export function appLinksIn(text: string, page: string) {
  const out: { start: number; end: number; link: AppLink }[] = [];
  for (const match of text.matchAll(/https?:\/\/[^\s<>"']+/g)) {
    const link = appLink(match[0], page);
    if (link)
      out.push({
        start: match.index,
        end: match.index + match[0].length,
        link,
      });
  }
  return out;
}

const firstName = (name: string) => name.split(/\s+/)[0] || name;

/** The chip the field draws for a link the chat's resolver answered: the same words and mark as AppLinkChip. */
export function resolvedFieldLink(
  start: number,
  end: number,
  value: LinkResolution,
  t: (text: string) => string,
): FieldLink {
  switch (value.kind) {
    case "message":
      return {
        start,
        end,
        kind: "message",
        label: `${value.name} ${t("em")} ${
          value.threadTitle ??
          (value.thread === CALL_THREAD
            ? t("Chat da call")
            : value.roomTitle || t("Você"))
        }`,
        mark: { kind: "person", email: value.author, avatar: value.avatar },
      };
    case "thread":
      return {
        start,
        end,
        kind: "thread",
        label:
          (value.thread === CALL_THREAD ? t("Chat da call") : value.title) +
          (value.ownerName ? ` · ${firstName(value.ownerName)}` : ""),
        mark: { kind: "thread" },
      };
    case "room":
      return {
        start,
        end,
        kind: "room",
        label: value.title,
        mark: {
          kind: "room",
          id: value.room,
          title: value.title,
          icon: value.icon ?? 0,
        },
      };
    case "dm":
      return {
        start,
        end,
        kind: "dm",
        label: value.name || t("Você"),
        mark: { kind: "person", email: value.email, avatar: value.avatar },
      };
    case "private":
      return {
        start,
        end,
        kind: "private",
        label: t("Sala sem acesso"),
        mark: { kind: "lock" },
      };
    default: {
      const unreachable: never = value;
      return unreachable;
    }
  }
}

/** The app links in the draft that the field draws as chips. One of your rooms, or a thread of this one, is its chip
 *  at once (what # writes); any other link to this app (a thread of another room, a message, a DM, a room you can't
 *  see) is the chip the chat draws for it once `resolve` has the answer, and its plain link until then. */
export function roomLinks(
  text: string,
  rooms: readonly ComposerRoom[],
  room: Pick<Room, "id" | "book" | "epics">,
  page: string,
  resolve?: Readonly<{
    read: (link: AppLink) => LinkResolution | null;
    t: (text: string) => string;
  }>,
): FieldLink[] {
  const out: FieldLink[] = [];
  for (const { start, end, link } of appLinksIn(text, page)) {
    const mine = rooms.find((item) => item.id === link.room);
    if (link.message === undefined && link.thread === undefined && mine) {
      out.push({
        start,
        end,
        kind: "room",
        label: mine.title,
        mark: { kind: "room", id: mine.id, title: mine.title, icon: mine.icon },
      });
      continue;
    }
    const epic =
      link.message === undefined && link.room === room.id
        ? room.epics.find((item) => item.id === link.thread)
        : undefined;
    if (epic?.title.trim()) {
      out.push({
        start,
        end,
        kind: "thread",
        label: `${mine?.title || room.book.title} › ${epic.title}`,
        mark: { kind: "thread" },
      });
      continue;
    }
    const value = resolve?.read(link);
    if (resolve && value)
      out.push(resolvedFieldLink(start, end, value, resolve.t));
  }
  return out;
}

/** The mention links in the draft that the field draws as the purple @name (mentions-as-links plan, PR 2): an agent
 *  of the room by id under its current full form, a member by uid under their @handle. A link to an id the room does
 *  not know stays its plain markdown (its stored label is never a chip). */
export function mentionFieldLinks(
  text: string,
  room: Pick<Room, "handles" | "uids">,
  agents: readonly ComposerAgent[],
  page: string,
): FieldLink[] {
  const out: FieldLink[] = [];
  if (!text.includes("[@")) return out;
  const handles = room.handles ?? {};
  for (const l of mentionLinks(text, page)) {
    const label =
      l.kind === "agent"
        ? // A channel bot by its own @name (@dex), never its internal owner's id.
          ((a) => a?.name && `@${agentShownTag(a.name, a.email, handles)}`)(
            agents.find((a) => a.agent_id === l.id),
          )
        : ((email) => email && `@${ownerHandle(email, handles[email])}`)(
            Object.keys(room.uids ?? {}).find((e) => room.uids![e] === l.id),
          );
    if (label)
      out.push({
        start: l.start,
        end: l.end,
        kind: l.kind,
        label,
        mark: { kind: "mention" },
      });
  }
  return out;
}

/** What a pick from the @ list inserts (PR 2): the link to its id when it has one (an agent's `a_` id, a member's
 *  uid), the plain @handle otherwise (an invite, a sandbox). The server links what it can either way. */
export function mentionInsert(
  pick: Readonly<{
    handle: string;
    agent: boolean;
    agent_id?: string | null;
    email: string;
    invite?: boolean;
  }>,
  room: Pick<Room, "uids">,
  origin?: string,
): string {
  if (pick.agent && pick.agent_id)
    return mentionLink("agent", pick.agent_id, pick.handle, origin);
  const uid = !pick.agent && !pick.invite ? room.uids?.[pick.email] : undefined;
  return uid
    ? mentionLink("person", uid, pick.handle, origin)
    : `@${pick.handle}`;
}
