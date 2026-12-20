import type {
  ArchivedResult,
  MeResult,
  SearchResult,
} from "../../../shared/schemas";
import { conversationOrder } from "../../../shared/state/select";
import { appRouteHash, type AppRouteTarget } from "../apps/model";
import { countsOf, roomNeedsYou, waitText } from "../waits/model";
import { tabNeedsYou } from "../../../shared/state/facts";
import { createApplicationCopy } from "../application/copy";
import { homeText, type HomeLanguage } from "./copy";
import { stripLeadingMention } from "../../../shared/refs";
import {
  isChatChannelId,
  isDmId,
  isOwnerOnlyId,
  isSmartInboxId,
} from "../../../shared/dm";
import { roomIconUrl } from "../../../shared/avatar";
import { isGroupBook } from "../room-scope/groupBook";
export type RoomSummary = MeResult["books"][number];
export type Wait = MeResult["waits"][number];
export type ArchivedRoom = ArchivedResult["books"][number];
export type RoomTarget = {
  roomId: string;
  thread?: string;
  messageId?: number;
  fileId?: string;
  document?: boolean;
  app?: AppRouteTarget;
  /** Opened from the Home's list (`?inbox=1`): on a computer the room is drawn beside the list, as a DM is
   *  (AppShell `listRoute`). `false`: a move that leaves the list on purpose (the title of the open thread, to its room). */
  inbox?: boolean;
  /** Phone: the room's threads list (`?threads=1`), the room's own page on a phone (Gui, b1e9be13fb69 a7a426c0). A
   *  computer ignores it: its threads are always in the sidebar. */
  threads?: boolean;
};
export const copyRoomTarget = (target: RoomTarget): RoomTarget => ({
  ...target,
  ...(target.app ? { app: { ...target.app } } : {}),
});
export const orderedRooms = (books: readonly RoomSummary[]) =>
  [...books].sort(
    (a, b) =>
      (a.position ?? 1e9) - (b.position ?? 1e9) ||
      (a.created_at ?? 0) - (b.created_at ?? 0),
  );
/** Your rooms without the DMs and the group conversations (those are listed with your DMs, `dmEntries`,
 *  `groupEntries`). */
export const roomsOnly = (books: readonly RoomSummary[]) =>
  books.filter((room) => !room.dm && !room.group);
type Starred = Readonly<Record<string, number | null>>;
function favoriteAt(room: RoomSummary, starred: Starred) {
  const pending = starred[room.id];
  return pending === undefined ? (room.favorite_at ?? 0) : (pending ?? 0);
}
/** A change on this screen wins until /api/me shows it. */
export const isFavorite = (room: RoomSummary, starred: Starred = {}) =>
  favoriteAt(room, starred) > 0;
/** The desktop sidebar lists the starred rooms in the order of their stars. */
export const favoriteRooms = (
  books: readonly RoomSummary[],
  starred: Starred = {},
) =>
  roomsOnly(books)
    .filter((room) => isFavorite(room, starred))
    .sort((a, b) => favoriteAt(a, starred) - favoriteAt(b, starred));
/** One DM in your list: whom it's with, and its room (a stand-in with the same id until someone writes). */
export type DmEntry = {
  /** The other person's email; yours for "Você". */
  email: string;
  /** Their name (or email); for "Você" the view writes its own label. */
  name: string;
  /** Their picture's version (a person's Avatar); yours is `me.avatar`. */
  version?: number | null;
  room: RoomSummary;
  self: boolean;
};
/** A DM's room before the server lists it (nothing written yet): its id and members, nothing else. */
export const standIn = (id: string, members: string[]): RoomSummary => ({
  id,
  title: null,
  folder: null,
  summary: null,
  updated_at: null,
  created_at: null,
  icon: null,
  busy_until: null,
  position: null,
  tint: null,
  opened_at: null,
  last_human_id: 0,
  last_agent_id: 0,
  read_id: 0,
  sandboxes_running: 0,
  members: members.join(","),
  dm: 1,
});
/**
 * Your DMs (src/dm.ts): "Você" (your own) and every conversation you've had,
 * newest first. A DM is listed by the server only once someone wrote in it;
 * "Você" carries a stand-in with the same id until then, so opening it works
 * the same. New conversations start from the "+" (people from your rooms).
 */
export function dmEntries(me: MeResult | null) {
  if (!me) return null;
  const made = new Map(
    me.books.filter((room) => room.dm).map((room) => [room.id, room]),
  );
  const entry = (email: string, id: string): DmEntry => ({
    email,
    name: personName(me, email),
    version: personVersion(me, email),
    room: made.get(id) ?? standIn(id, [...new Set([me.email, email])]),
    self: email === me.email,
  });
  const talked = [...made.values()]
    .filter((room) => room.id !== me.dm)
    .map((room) =>
      entry(
        roomMembers(room).find((value) => value !== me.email) ?? me.email,
        room.id,
      ),
    )
    .filter((dm) => !dm.self)
    .sort((a, b) => (b.room.updated_at ?? 0) - (a.room.updated_at ?? 0));
  return { self: entry(me.email, me.dm), talked };
}
/**
 * Your own DM ("Você") read in the language the app shows. The server titles
 * it in the room's language (src/dm.ts `dmTitle`: its owner's saved one), so an
 * English app opened on a Portuguese account would show "Você". Same object
 * when nothing changes, so stores don't redraw.
 */
export function titleOwnDm<
  R extends {
    me: string;
    members: readonly string[];
    book: { title: string; dm?: boolean | null };
  },
>(room: R, lang: HomeLanguage): R {
  if (!room.book.dm || room.members.some((email) => email !== room.me))
    return room;
  const title = homeText(lang, "you");
  return room.book.title === title
    ? room
    : { ...room, book: { ...room.book, title } };
}
/**
 * A group conversation (MeBook.group) as the open room: `book.group` set, so the room draws with a DM's layout
 * (Thales: "o chat em grupo deve aparecer na mesma UI de DMs"). The room's socket does not know it is a group: /api/me
 * does. Same object when nothing changes, so stores don't redraw.
 */
export function markGroup<R extends { id: string; book: object }>(
  room: R,
  me: MeResult | null,
): R {
  const group = isGroupRoom(me, room.id);
  return isGroupBook(room.book) === group
    ? room
    : { ...room, book: { ...room.book, group } };
}
/** A room drawn as a conversation (a DM's layout): a DM, or one of your group conversations. */
export const isConversationRoom = (me: MeResult | null, roomId: string) =>
  isDmId(roomId) || isChatChannelId(roomId) || isGroupRoom(me, roomId);
/** The DMs a room switcher lists: "Você" and the ones you've talked in. */
export function switcherDms(me: MeResult | null) {
  const dms = dmEntries(me);
  return dms ? [dms.self, ...dms.talked] : [];
}
/** The DMs the Inbox's All lists among the threads (InboxNav): every DM you talked in, and your own ("Você") once
 *  something was written there, as the phone's chat list (chatList) has it. The never-written stand-in stays out. */
export function inboxDms(me: MeResult | null) {
  const dms = dmEntries(me);
  if (!dms) return [];
  const self = me?.books.find((room) => room.id === me.dm && room.dm);
  // The Inbox is the pinned "chat" on top of the list (web/features/smart-inbox/ChatPinned), not a row.
  return [
    ...(self?.last_text ? [dms.self] : []),
    ...dms.talked.filter((dm) => !isOwnerOnlyId(dm.room.id)),
  ];
}
/** Your Inbox's row in /api/me (src/services.ts), once it has a line (chat's notices are written there,
 *  src/chatChannel.ts): the pinned "chat" reads its last line and unread from it. */
export const inboxChatRow = (me: MeResult | null | undefined) =>
  me?.books.find((room) => isSmartInboxId(room.id)) ?? null;
/** The DM this room id is, when it's one of yours: whom it's with (its face and name stand for it). */
export const dmEntry = (me: MeResult | null, roomId: string) =>
  switcherDms(me).find((entry) => entry.room.id === roomId);
/** A room's name in a list across rooms (waits, the inbox's All tab): a DM is named after the other person ("Você"
 *  for your own, in the app's language), not with the pair title its row keeps (src/dm.ts). */
export function roomLabel(
  me: MeResult | null,
  roomId: string,
  title: string,
  lang: HomeLanguage,
) {
  const dm = dmEntry(me, roomId);
  return dm ? (dm.self ? homeText(lang, "you") : dm.name) : title;
}
/** The DMs someone wrote in that you haven't read (not the open one), newest first, each with about how many messages
 *  are new (message ids are per room, so the gap counts them): the rail shows them under Home. A DM the counts have as
 *  unread for you shows too: an alert draws it with the chime, before /api/me has the message. Your own DM ("Você")
 *  shows only for news from your agents (a done post, or a reply to your message: books.last_news_id), not for every
 *  routine line of theirs. */
export function unreadDms(
  me: MeResult | null,
  seen: Readonly<Record<string, number>>,
  current: string | null,
) {
  const dms = dmEntries(me);
  if (!dms) return [];
  const counts = countsOf(me);
  const readTo = (entry: DmEntry) =>
    Math.max(entry.room.read_id, seen[entry.room.id] ?? 0);
  const self =
    (dms.self.room.last_news_id ?? 0) > readTo(dms.self) ? [dms.self] : [];
  return [
    ...self,
    ...dms.talked.filter(
      (entry) =>
        // The Inbox's news show on its pinned "chat" (ChatPinned), not as a second picture here.
        !isOwnerOnlyId(entry.room.id) &&
        (unread(entry.room, seen[entry.room.id] ?? 0) ||
          roomNeedsYou(counts, entry.room.id) > 0),
    ),
  ]
    .filter((entry) => entry.room.id !== current)
    .map((entry) => ({
      ...entry,
      count: Math.max(
        1,
        Math.max(entry.room.last_human_id, entry.room.last_agent_id) -
          readTo(entry),
      ),
    }))
    .sort((a, b) => (b.room.updated_at ?? 0) - (a.room.updated_at ?? 0));
}
/** One group conversation in your DM list (src/rooms.ts openGroup, MeBook.group): its room, and the other people
 *  in it, for its names and its stacked faces. */
export type GroupEntry = {
  room: RoomSummary;
  others: { email: string; name: string; version?: number | null }[];
};
/** Your group conversations, newest first: an ordinary room each, listed with the DMs ("Conversas"). */
export function groupEntries(me: MeResult | null): GroupEntry[] {
  if (!me) return [];
  return me.books
    .filter((room) => room.group === 1 && !room.dm)
    .map((room) => ({
      room,
      others: roomMembers(room)
        .filter((email) => email !== me.email)
        .map((email) => ({
          email,
          name: personName(me, email),
          version: personVersion(me, email),
        })),
    }))
    .sort((a, b) => (b.room.updated_at ?? 0) - (a.room.updated_at ?? 0));
}
/** This room is one of your group conversations: like a DM, it belongs to your home. */
export const isGroupRoom = (me: MeResult | null, roomId: string) =>
  !!me?.books.some((room) => room.id === roomId && room.group === 1);
/** Every DM id you have (yours and each one you've talked in): the rail's home logo is current in any of them. */
export const dmIds = (me: MeResult | null) =>
  new Set(
    me
      ? [me.dm, ...me.books.filter((room) => room.dm).map((room) => room.id)]
      : [],
  );
/** What waits on you, by room: one pass, then a lookup per row. */
export function waitsByRoom<W extends { book_id: string }>(
  waits: readonly W[],
) {
  const map = new Map<string, W[]>();
  for (const wait of waits)
    map.set(wait.book_id, [...(map.get(wait.book_id) ?? []), wait]);
  return map;
}
/**
 * A room's state in words: a call that is on (the green speaker), then the order of the avatar's three signals: what
 * waits on you (the number), who wrote since you looked (the dot), an agent
 * working (the ✻); then a cloud sandbox running, which has no mark on the
 * avatar. The rail's tooltip lists them all; a DM row shows the first.
 */
export function roomStatus(
  room: RoomSummary,
  seen: number,
  waiting: number,
  now: number,
  lang: HomeLanguage,
) {
  const news = unread(room, seen);
  return [
    callText(room, lang),
    waiting ? homeText(lang, "waiting", { n: waiting }) : "",
    news ? homeText(lang, news === "human" ? "newHuman" : "newAgent") : "",
    (room.busy_until ?? 0) > now ? homeText(lang, "busy") : "",
    room.sandboxes_running ? homeText(lang, "cloud") : "",
  ].filter(Boolean);
}
/** Who is in the room's call now (MeBook.in_call, a JSON array of names): empty when no call is on. */
export function callNames(room: Pick<RoomSummary, "in_call">): string[] {
  if (!room.in_call) return [];
  try {
    const names: unknown = JSON.parse(room.in_call);
    return Array.isArray(names)
      ? names.filter((name): name is string => typeof name === "string")
      : [];
  } catch {
    return [];
  }
}
/** "Na call: Ana, Bia" (the rail's tooltip, the phone's row); "" when no call is on. */
export function callText(
  room: Pick<RoomSummary, "in_call">,
  lang: HomeLanguage,
) {
  const names = callNames(room);
  if (!names.length) return "";
  const shown = names.slice(0, 4).join(", ");
  return homeText(lang, "inCall", {
    names:
      names.length > 4
        ? `${shown} ${homeText(lang, "more", { n: names.length - 4 })}`
        : shown,
  });
}
export const recentRooms = (books: readonly RoomSummary[]) =>
  [...books].sort(
    (a, b) =>
      (b.opened_at ?? 0) - (a.opened_at ?? 0) ||
      (b.updated_at ?? 0) - (a.updated_at ?? 0),
  );
export const unread = (room: RoomSummary, seen = 0) =>
  room.last_human_id > Math.max(room.read_id, seen)
    ? "human"
    : room.last_agent_id > Math.max(room.read_id, seen)
      ? "agent"
      : null;
/** How many messages came since you read the room, for a phone's chat row: room ids count up, so the newest
 *  person's message less the last one you read (agent lines in between count too). "dot": only an agent wrote. */
export const unreadCount = (
  room: RoomSummary,
  seen = 0,
): number | "dot" | null => {
  const kind = unread(room, seen);
  return kind === "human"
    ? Math.max(1, room.last_human_id - Math.max(room.read_id, seen))
    : kind === "agent"
      ? "dot"
      : null;
};
/** Whether a chat row has unread activity, including an unread thread or an agent's message. */
export function roomHasUnread(
  room: RoomSummary,
  counts: ReturnType<typeof countsOf>,
  seen: number,
  open = false,
) {
  return roomNeedsYou(counts, room.id) > 0 || (!open && !!unread(room, seen));
}
/** An ask of you by a person (m<msg>): it @s you, or a person asked you something. */
export const asksYou = (wait: Wait) => wait.ref.startsWith("m");
type PersonInfo = { name?: string | null; avatar?: number | null };
// The account session replaces its snapshot when person data changes.
const peopleBySnapshot = new WeakMap<MeResult, Map<string, PersonInfo>>();

/** The home, Inbox and room views share these lookups for the same account snapshot. */
function knownPerson(
  me: MeResult | null,
  email: string,
): PersonInfo | undefined {
  if (!me) return;
  let people = peopleBySnapshot.get(me);
  if (!people) {
    const indexed = new Map<string, PersonInfo>();
    const add = (email: string, source: PersonInfo) => {
      const person = indexed.get(email) ?? {};
      if (!person.name && source.name) person.name = source.name;
      if (source.avatar && (!person.avatar || source.avatar > person.avatar))
        person.avatar = source.avatar;
      indexed.set(email, person);
    };
    // Names take the first source that has one. Picture versions take the newest.
    for (const sources of [me.people, me.friends, me.requests])
      for (const source of sources ?? []) add(source.email, source);
    for (const room of me.books ?? []) {
      if (!room.dm) continue;
      const source = { name: room.peer_name, avatar: room.peer_avatar };
      for (const member of roomMembers(room))
        if (member !== me.email) add(member, source);
    }
    peopleBySnapshot.set(me, indexed);
    people = indexed;
  }
  return people.get(email);
}
/** The newest of picture versions (they are timestamps): every source agrees on the newest one it has seen. */
export const newestVersion = (
  versions: readonly (number | null | undefined)[],
) =>
  versions.reduce<number | null | undefined>(
    (best, v) => (v && (!best || v > best) ? v : best),
    undefined,
  );
/** The version of someone's picture your home knows (a person's Avatar draws it): yours is always `me.avatar`, anyone
 *  else's the newest any home list carries. The home half of `roomAvatarVersion`, so both agree on the same data. */
export const personVersion = (me: MeResult | null, email: string) =>
  me?.email === email
    ? me.avatar
    : (knownPerson(me, email)?.avatar ?? undefined);
/** Their name when your home knows it, else their email. */
export const personName = (me: MeResult | null, email: string) =>
  (me?.email === email ? me.name : knownPerson(me, email)?.name) || email;
export const roomMembers = (room: RoomSummary) =>
  (room.members ?? "").split(",").filter(Boolean);
export const roomIcon = (room: RoomSummary) => roomIconUrl(room.id, room.icon);
/** The room tile in the corner of a thread's row (ThreadInbox `roomIcon`), by room id: its icon, else null (the
 *  marble its title draws). One function for every list of threads, on a computer and on a phone (Gimenes, df22340d
 *  msg 3484: the phone's Threads drew the marble where the computer drew the icon). */
export const roomIconById = (
  me: Pick<MeResult, "books"> | null | undefined,
) => {
  const icons = new Map(
    (me?.books ?? []).map((room) => [room.id, roomIcon(room)]),
  );
  return (id: string) => icons.get(id) || null;
};
export const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
export const roomMatches = (books: readonly RoomSummary[], query: string) =>
  orderedRooms(books)
    .filter(
      (room) =>
        !query ||
        fold(room.title ?? "").includes(fold(query)) ||
        fold(room.folder ?? "").includes(fold(query)),
    )
    .slice(0, 12);
/** The rooms Search lists, in the order its rows (and the arrow keys) go: your rooms first, then your DMs. */
export const searchRooms = (books: readonly RoomSummary[], query: string) => {
  const found = roomMatches(books, query);
  return [
    ...found.filter((room) => !room.dm),
    ...found.filter((room) => room.dm),
  ];
};
export const messageIdentity = (value: string | number | undefined) => {
  if (value === undefined) return undefined;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
};
export function targetHref(target: RoomTarget) {
  const query = new URLSearchParams();
  if (target.thread && target.thread !== "main") query.set("t", target.thread);
  if (target.inbox) query.set("inbox", "1");
  if (target.threads) query.set("threads", "1");
  return `/b/${encodeURIComponent(target.roomId)}${query.size ? `?${query}` : ""}${target.fileId ? "#f" + encodeURIComponent(target.fileId) : target.messageId ? "#m" + target.messageId : target.document ? "#doc" : target.app ? (appRouteHash(target.app) ?? "") : ""}`;
}
/** A wait opens its thread by the one open rule (chat-viewport): at what you last read, else the end, never at the
 *  message that asks (Gimenes, deco.chat df22340d msg 3748). */
export function waitTarget(wait: Wait): RoomTarget {
  return { roomId: wait.book_id, thread: wait.thread };
}
export const messageTarget = (
  message: SearchResult["messages"][number],
): RoomTarget => ({
  roomId: message.room_id,
  thread: message.thread,
  messageId: messageIdentity(message.id),
});
export const epicTarget = (
  epic: SearchResult["epics"][number],
): RoomTarget => ({ roomId: epic.room_id, thread: epic.id });
export const tintClasses = {
  blue: "bg-primary/15 text-primary",
  green: "bg-success/15 text-foreground",
  yellow: "bg-warning/15 text-foreground",
  orange: "bg-warning/25 text-foreground",
  pink: "bg-destructive/15 text-foreground",
  purple: "bg-secondary text-secondary-foreground",
  none: "bg-muted text-foreground",
} as const;
// A room's tint shows as a backdrop around its rail tile (22% of the tint),
// not on the tile itself.
const roomRailTintClasses = {
  blue: "bg-room-tint-blue/22",
  green: "bg-room-tint-green/22",
  yellow: "bg-room-tint-yellow/22",
  orange: "bg-room-tint-orange/22",
  pink: "bg-room-tint-pink/22",
  purple: "bg-room-tint-purple/22",
} as const;
export const roomRailTint = (room: RoomSummary) =>
  room.tint && Object.hasOwn(roomRailTintClasses, room.tint)
    ? roomRailTintClasses[room.tint as keyof typeof roomRailTintClasses]
    : undefined;
export const roomTint = (room: RoomSummary) =>
  tintClasses[
    room.tint && Object.hasOwn(tintClasses, room.tint)
      ? (room.tint as keyof typeof tintClasses)
      : "none"
  ];
/** A wait where your own Claude is blocked on you (a permission ask or a question). */
export const claudeWait = (wait: Wait) => /^[ab]/.test(wait.ref);
/**
 * The phone home's triage: waits grouped by room. Rooms where your Claude is
 * blocked come first, then the room with the newest ask; inside a room, the
 * Claude's asks first, then newest first.
 */
export function waitGroups(waits: readonly Wait[]) {
  const groups = new Map<
    string,
    { roomId: string; title: string; waits: Wait[] }
  >();
  for (const wait of waits) {
    const group = groups.get(wait.book_id) ?? {
      roomId: wait.book_id,
      title: wait.room,
      waits: [],
    };
    group.waits.push(wait);
    groups.set(wait.book_id, group);
  }
  const byUrgency = (a: Wait, b: Wait) =>
    Number(claudeWait(b)) - Number(claudeWait(a)) || b.ts - a.ts;
  return [...groups.values()]
    .map((group) => ({
      ...group,
      waits: group.waits.sort(byUrgency),
      blocked: group.waits.some(claudeWait),
    }))
    .sort(
      (a, b) =>
        Number(b.blocked) - Number(a.blocked) ||
        (b.waits[0]?.ts ?? 0) - (a.waits[0]?.ts ?? 0),
    );
}
/** The triage filters: your Claude's asks, people's asks (and chat's), your tasks in review. */
export type WaitKind = "claude" | "asks" | "reviews";
export const waitKind = (wait: Wait): WaitKind =>
  claudeWait(wait) ? "claude" : /^[te]/.test(wait.ref) ? "reviews" : "asks";
/**
 * A wait's text as one plain line for the home: markdown marks out, links as
 * their text, bare URLs as host + path, the hook's ⏸/❓ opener and a leading
 * @mention dropped, whitespace collapsed.
 */
export function plainWaitText(value: string) {
  return stripLeadingMention(
    value
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(
        /https?:\/\/(?:www\.)?([^\s/)]+)(\/[^\s)]*)?/g,
        (_, host: string, path = "") =>
          host +
          (path.length > 24
            ? path.slice(0, 23) + "…"
            : path === "/"
              ? ""
              : path),
      )
      .replace(/(\*\*|__|`+|~~)/g, "")
      .replace(/^[\s>#*-]*(?:[⏸❓]️?\s*)?/u, "")
      .replace(
        /^(?:Seu Claude|Your Claude) (?:pede permissão|pergunta|quer seguir com este plano|asks? (?:for )?permission|asks|wants to go ahead with this plan):?\s*/iu,
        "",
      ),
  )
    .replace(/\s+/g, " ")
    .trim();
}
/** A wait's line for the home, plain: an open thread of yours reads as its state ("Pronta pra fechar · 3/3 tarefas"). */
export const homeWaitText = (wait: Wait, lang: HomeLanguage) =>
  plainWaitText(
    waitText(wait, createApplicationCopy(lang), lang === "en" ? "en" : "pt"),
  );
/**
 * The phone's list of rooms, like a chat app: every room and DM you talked in,
 * unread first, then the newest message in each group. Your own DM ("Você")
 * appears once you wrote there.
 */
export function chatList(
  me: MeResult | null,
  seen: Readonly<Record<string, number>> = {},
) {
  if (!me) return [];
  const counts = countsOf(me);
  const dms = new Map(switcherDms(me).map((entry) => [entry.room.id, entry]));
  return [...me.books]
    .filter(
      (room) =>
        !room.dm ||
        (dms.has(room.id) && (!dms.get(room.id)?.self || room.last_text)),
    )
    .map((room) => ({
      room,
      dm: dms.get(room.id),
      at: room.updated_at ?? 0,
      unread: roomHasUnread(room, counts, seen[room.id] ?? 0),
    }))
    .sort(conversationOrder);
}
/** A phone's foot bar splits the list (Dex, 05315d44; Gimenes, df22340d msg 3438): Salas is your rooms, DMs your DMs
 *  and groups (and the old "chat" channel), each unread first. The smart Inbox is in neither: it is the bar's Inbox.
 *  "all" is the one list of a home with no foot bar. */
export type ChatListKind = "all" | "rooms" | "dms";
export function chatListOf(
  me: MeResult | null,
  seen: Readonly<Record<string, number>> = {},
  kind: ChatListKind = "all",
) {
  const rows = chatList(me, seen);
  if (kind === "all") return rows;
  return rows.filter(
    ({ room }) =>
      !isSmartInboxId(room.id) &&
      isConversationRoom(me, room.id) === (kind === "dms"),
  );
}
/** The phone bar's numbers (shared/state/facts.ts tabNeedsYou): a DM, a group or the old chat channel is a DMs one, as
 *  the DMs tab lists it (chatListOf). */
export const phoneTabCounts = (me: MeResult | null) =>
  tabNeedsYou(countsOf(me), (room) => isConversationRoom(me, room));
/**
 * A room's newest message as one line under its name: "Você: …", "Ana: …",
 * "Claude: …" or "chat: …". A DM leaves out the other person's name (the row
 * is theirs). A room with no stored line yet shows its summary.
 */
export function lastLine(
  room: RoomSummary,
  me: MeResult | null,
  lang: HomeLanguage,
  dm?: DmEntry,
) {
  const text = plainWaitText(room.last_text ?? "");
  if (!text) return room.summary ?? "";
  const by = room.last_by ?? "";
  const who = room.last_agent
    ? "Claude"
    : by === "ai"
      ? dm?.email === "ai"
        ? ""
        : "chat"
      : by && by === me?.email
        ? homeText(lang, "you")
        : dm
          ? ""
          : (room.last_by_name ?? by.split("@")[0]).split(" ")[0];
  return who ? `${who}: ${text}` : text;
}
