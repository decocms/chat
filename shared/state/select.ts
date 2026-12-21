// The reads of the state module (web/features/state/): one pure function for each fact that a view shows. They read
// the facts as drawn (the server's copies with the intents over them), never /api/me or a room directly.
import { isChatChannelId, isDmId, isSmartInboxId } from "../dm";
import { ownDm } from "./facts";
import type { InboxThread } from "../schemas";
import type { Conversation, Facts, RoomFacts, Scope, Server } from "./types";

/** The newest activity first, as WhatsApp: unread or not plays no part (Gui and Gimenes, thread 000df478: an unread
 *  part on top made a thread you opened drop out of sight). The one order of every list. */
export function conversationOrder(a: { at: number }, b: { at: number }) {
  return b.at - a.at;
}

/** A list of threads with your notifications on top: the rows with a red number (`red`, a u wait: a mention, a reply
 *  to you, a task in review) first, then the others, each part in the order it came (conversationOrder). Only the red
 *  number moves a row, not bold (thread 000df478: an unread part on top buried a thread you opened).
 *  No list uses it today: every list is newest first (conversationOrder; Gimenes, deco.chat df22340d msg 4594). It is
 *  kept for the sort button being designed (thread df22340d), which turns this order on. */
export function notifiedFirst<T>(rows: readonly T[], red: (row: T) => number) {
  const top: T[] = [],
    rest: T[] = [];
  for (const row of rows) (red(row) > 0 ? top : rest).push(row);
  return [...top, ...rest];
}

/** A room drawn as a conversation (a DM's layout): a DM, the old chat channel, or one of your groups. */
export const isConversation = (facts: Facts, room: string) =>
  rowKind(facts.rooms.get(room) ?? { id: room }) === "dms";

/** A thread that the Inbox lists: not a room's main, not the smart Inbox's own, not done, not dismissed. */
const inboxThread = (
  one: Pick<Conversation, "room" | "thread" | "done" | "dismissed">,
) =>
  one.thread !== "main" &&
  !isSmartInboxId(one.room) &&
  !one.done &&
  !one.dismissed;

/** The phone bar's tabs: Threads, the threads that the Inbox lists (its number is its red rows: a done or dismissed
 *  thread, or one of the smart Inbox, is in no tab); Salas, the mains of your rooms; DMs, the mains of your DMs and
 *  groups. The smart Inbox's own main is in none: it is no row of Salas or DMs. */
function tabOf(
  facts: Facts,
  one: Pick<Conversation, "room" | "thread" | "done" | "dismissed">,
) {
  if (one.thread !== "main") return inboxThread(one) ? "threads" : null;
  return rowKind(facts.rooms.get(one.room) ?? { id: one.room });
}

function inScope(
  facts: Facts,
  scope: Scope,
  one: Pick<Conversation, "room" | "thread" | "done" | "dismissed">,
) {
  if (scope === "all") return tabOf(facts, one) !== null;
  if (typeof scope === "string") return tabOf(facts, one) === scope;
  if ("rooms" in scope) return scope.rooms.includes(one.room);
  if ("folder" in scope)
    return facts.rooms.get(one.room)?.rail_folder === scope.folder;
  return (
    one.room === scope.room &&
    (scope.thread === undefined || one.thread === scope.thread)
  );
}

/** A conversation's red number counts while a list shows it: a done or dismissed thread is on no list (not the Inbox,
 *  not its room's sidebar), so it is in no number, not even its room's. */
const counted = (one: Conversation) =>
  one.red > 0 && (one.thread === "main" || (!one.done && !one.dismissed));

/** The red number of a scope: the conversations unread for you there, 1 each. Every red number on screen is this one
 *  (the tabs, the rail, the tiles, the folders, the rows, the title, the favicon, the app's icon). */
export function badge(facts: Facts, scope: Scope) {
  let sum = 0;
  for (const one of facts.conversations.values())
    if (counted(one) && inScope(facts, scope, one)) sum += one.red;
  return sum;
}

/** A thread row is bold when the thread has anything new since you read it, everywhere (Gimenes, decision B of
 *  divergence 3, #1505): its newest message is past your read point, for you or not, or it has a red number. A
 *  thread you dismissed is plain. The one rule of every list of threads: Conversas and the smart Inbox, the phone's
 *  Threads tab, a pinned room's list and a room's own threads list (its sidebar and the phone's panel). */
export const threadBold = (
  one: Pick<Conversation, "red" | "lastId" | "readId" | "dismissed">,
) => !one.dismissed && (one.red > 0 || one.lastId > one.readId);

export type ThreadRow = Conversation & {
  key: string;
  head: InboxThread;
  /** Bold (threadBold). */
  unread: boolean;
};

/** The open threads that a list shows in a scope, in the one order: the threads with a head (an Inbox page has them,
 *  or a wait asks you something there). Not a room's main, not the smart Inbox's threads, not a done or dismissed
 *  one, and not one that only the counts know. */
export function threadRows(facts: Facts, scope: Scope): ThreadRow[] {
  const rows: ThreadRow[] = [];
  for (const [key, one] of facts.conversations)
    if (one.head && inboxThread(one) && inScope(facts, scope, one))
      rows.push({ ...one, key, head: one.head, unread: threadBold(one) });
  return rows.sort(conversationOrder);
}

/** The list a room's row is in: "rooms" (Salas, the rail, the room grid) or "dms" (a DM, the legacy chat channel, a
 *  group conversation: a DM's layout). The smart Inbox is in neither: it is the bar's Inbox and the pinned "chat". */
export function rowKind(
  room: Partial<Pick<RoomFacts, "dm" | "group">> & { id: string },
): "rooms" | "dms" | null {
  if (isSmartInboxId(room.id)) return null;
  return room.dm ||
    room.group === 1 ||
    isDmId(room.id) ||
    isChatChannelId(room.id)
    ? "dms"
    : "rooms";
}

/** One room's or DM's row: every list of rooms and DMs draws this one (the rail, the room grid, the DM list, the
 *  phone's Salas and DMs, the Inbox's DMs, the switcher, the menus). */
export type RoomRow = {
  room: RoomFacts;
  kind: "rooms" | "dms" | null;
  /** Your own DM ("Você"). */
  self: boolean;
  /** The newest activity (ms), for the order. */
  at: number;
  /** The room's red number: its conversations summed (main and threads). */
  red: number;
  /** Bold, and first in the order: its red number, or new messages in its main. */
  unread: boolean;
  /** Who wrote in its main since your read point: a person, only agents, or nobody. The rail's edge mark. */
  news: "human" | "agent" | null;
  /** About how many messages are new (room ids count up: the newest person's message less your read point), "dot"
   *  when only agents wrote. The badge's tooltip. */
  newCount: number | "dot" | null;
};

function rowOf(
  facts: Facts,
  room: RoomFacts,
  red: number,
  open: string | null,
): RoomRow {
  const main = facts.conversations.get(`${room.id}/main`);
  const self = ownDm(room);
  // The room on screen: what you read there is not new (its red number still counts until the server reads it).
  const bold = room.id !== open && !!main?.bold;
  const readId = readPoint(facts, room.id, "main");
  const news = !bold
    ? null
    : self
      ? (room.last_news_id ?? 0) > readId
        ? "agent"
        : null
      : room.last_human_id > readId
        ? "human"
        : room.last_agent_id > readId
          ? "agent"
          : null;
  return {
    room,
    kind: rowKind(room),
    self,
    at: main?.at ?? room.updated_at ?? 0,
    red,
    unread: red > 0 || bold,
    news,
    newCount:
      news === "human"
        ? Math.max(1, room.last_human_id - readId)
        : news === "agent"
          ? "dot"
          : null,
  };
}

/** One room's row (a tile, a link, a menu). `open`: the room on screen. Null when /api/me does not list it. */
export function roomRow(
  facts: Facts,
  room: string,
  open: string | null = null,
): RoomRow | null {
  const found = facts.rooms.get(room);
  return found ? rowOf(facts, found, badge(facts, { room }), open) : null;
}

/** The room has something to read: its red number, or new messages in its main. "Marcar como lido" is on for it. */
export const roomUnread = (facts: Facts, room: string) =>
  !!roomRow(facts, room)?.unread;

/** The rows that a list shows in a scope, in the one order (the newest first). "rooms" is Salas and the
 *  rail, "dms" every DM and group that /api/me lists (a DM once someone wrote there, "Você" too), "all" both; the smart
 *  Inbox is in none of them, only in a scope that names it. `open`: the room on screen. */
export function roomRows(
  facts: Facts,
  scope: Scope,
  open: string | null = null,
): RoomRow[] {
  const reds = new Map<string, number>();
  for (const one of facts.conversations.values())
    if (counted(one)) reds.set(one.room, (reds.get(one.room) ?? 0) + one.red);
  const rows: RoomRow[] = [];
  for (const room of facts.rooms.values()) {
    const kind = rowKind(room);
    const shown =
      scope === "all"
        ? kind !== null
        : scope === "rooms" || scope === "dms"
          ? kind === scope
          : typeof scope === "string"
            ? false
            : "rooms" in scope
              ? scope.rooms.includes(room.id)
              : "folder" in scope
                ? room.rail_folder === scope.folder
                : room.id === scope.room;
    if (shown) rows.push(rowOf(facts, room, reds.get(room.id) ?? 0, open));
  }
  return rows.sort(conversationOrder);
}

/** Your read point in a conversation: the unread line, a row's unread messages and its read mentions read it. The
 *  room's read point (its main's: /api/me `read_id`, the open room's receipt, a read a moment ago) covers every thread,
 *  as the Book's markRead moves it; a thread's own read point, when a copy has one, can only be further. */
export const readPoint = (facts: Facts, room: string, thread: string) =>
  Math.max(
    facts.conversations.get(`${room}/main`)?.readId ?? 0,
    facts.conversations.get(`${room}/${thread}`)?.readId ?? 0,
  );

/** The person has the app open (the person socket), or is in the open room. */
export const online = (server: Server, email: string) =>
  !!server.online[email] || !!server.room?.online?.includes(email);
