// The facts of the state module (web/features/state/): the counts below, and `facts(server)`, every conversation's red
// number, bold, read point, order time and asks from the server's copies.
//
// "Precisa de você": the one number the tray, a room's tile, a folder and a thread show, from the waits (D1 `waits`,
// MeWait). Browser-safe. Notification = unread (Gimenes, 04/12): it counts the conversations unread for you (u, one
// per conversation: shared/threadForYou.ts, written by the room, src/book.ts pingUnread), 1 each. What waits on you to
// act (t, a, b, e) is in "Pra fazer", and a mention (m) still goes to MCP `pending` and the e-mail, not to the number.
// A room = the sum of its threads; the tray = the sum of the rooms. A conversation unread but not for you is bold.
// The server sends the same numbers for every wait, with no cap (src/rooms.ts waitCountsFor, NEEDS_YOU_SQL).
import { isSmartInboxId } from "../dm";
import { epicStatus } from "../epicStatus";
import type { MeResult } from "../schemas";
import { isUnreadWait } from "../threadForYou";
import type { Conversation, Facts, Server } from "./types";

export type NeedsYouWait = {
  book_id: string;
  thread: string;
  ref: string;
  text: string;
  author: string;
};
/** How many actions waits on you, per room, per thread: {room: {thread: n}}. Threads with 0 are left out. */
export type NeedsYouCounts = Record<string, Record<string, number>>;

/** The waits of one conversation as one number: 1 when it is unread for you (a u wait), else 0. */
export function needsYou(waits: readonly Pick<NeedsYouWait, "ref">[]) {
  return waits.some(isUnreadWait) ? 1 : 0;
}

/** needsYou for every thread of every room, from a list of waits. */
export function needsYouCounts(waits: readonly NeedsYouWait[]): NeedsYouCounts {
  const groups = new Map<string, Map<string, NeedsYouWait[]>>();
  for (const wait of waits) {
    const room = groups.get(wait.book_id) ?? new Map<string, NeedsYouWait[]>();
    groups.set(wait.book_id, room);
    room.set(wait.thread, [...(room.get(wait.thread) ?? []), wait]);
  }
  const out: NeedsYouCounts = {};
  for (const [room, threads] of groups)
    for (const [thread, list] of threads) {
      const n = needsYou(list);
      if (n) (out[room] ??= {})[thread] = n;
    }
  return out;
}

/** "Precisa de você" per room, per thread: /api/me's counts, which the personal session already drew without what you
 *  resolved a moment ago; a copy from before them is counted from its waits. One count for the tray (totalNeedsYou), a
 *  room or a folder (roomNeedsYou) and a thread (threadNeedsYou), so they add up. */
export const countsOf = (
  me: Pick<MeResult, "waits" | "counts"> | null | undefined,
): NeedsYouCounts => me?.counts ?? needsYouCounts(me?.waits ?? []);

/** A room's number: its threads summed. */
export const roomNeedsYou = (counts: NeedsYouCounts, room: string) =>
  Object.values(counts[room] ?? {}).reduce((sum, n) => sum + n, 0);

/** A thread's number. */
export const threadNeedsYou = (
  counts: NeedsYouCounts,
  room: string,
  thread: string,
) => counts[room]?.[thread] ?? 0;

/** The tray's number (the Inbox): every room summed, or only `rooms`. */
export const totalNeedsYou = (
  counts: NeedsYouCounts,
  rooms?: Iterable<string>,
) =>
  [...(rooms ?? Object.keys(counts))].reduce(
    (sum, room) => sum + roomNeedsYou(counts, room),
    0,
  );

/** The numbers of the phone's bar, from the one count (Gimenes, df22340d msgs 3748 and 3798): Threads, the threads unread
 *  for you outside a room's main (the rail's cube too); Salas, the mains of your rooms; DMs, the mains of your DMs and
 *  groups (`conversation`); Inbox, the three summed. The smart Inbox's own main is in none: it is no row of Salas or DMs. */
export type TabNeedsYou = {
  inbox: number;
  threads: number;
  rooms: number;
  dms: number;
};
export function tabNeedsYou(
  counts: NeedsYouCounts,
  conversation: (room: string) => boolean,
): TabNeedsYou {
  let threads = 0,
    rooms = 0,
    dms = 0;
  for (const [room, list] of Object.entries(counts))
    for (const [thread, n] of Object.entries(list))
      if (thread !== "main") threads += n;
      else if (isSmartInboxId(room)) continue;
      else if (conversation(room)) dms += n;
      else rooms += n;
  return { inbox: threads + rooms + dms, threads, rooms, dms };
}

/** The counts as drawn: the server's numbers less what the app hid a moment ago (waits/optimistic.ts). `before` is the
 *  waits list the counts came with, `after` the same list without the hidden waits; each thread drops by what its
 *  listed waits drop by, never below 0. */
export function withoutHidden(
  counts: NeedsYouCounts,
  before: readonly NeedsYouWait[],
  after: readonly NeedsYouWait[],
): NeedsYouCounts {
  if (before.length === after.length) return counts;
  const was = needsYouCounts(before),
    now = needsYouCounts(after);
  const out: NeedsYouCounts = {};
  for (const [room, threads] of Object.entries(counts))
    for (const [thread, n] of Object.entries(threads)) {
      const left =
        n -
        (threadNeedsYou(was, room, thread) - threadNeedsYou(now, room, thread));
      if (left > 0) (out[room] ??= {})[thread] = left;
    }
  return out;
}

export const conversationKey = (room: string, thread: string) =>
  `${room}/${thread}`;

/** A conversation that no copy has yet. */
export const blank = (room: string, thread: string): Conversation => ({
  room,
  thread,
  red: 0,
  mention: false,
  bold: false,
  readId: 0,
  lastId: 0,
  at: 0,
  asks: [],
  done: false,
  dismissed: false,
  listed: false,
});

const built = new WeakMap<Server, Facts>();

/** The facts of the server's copies, with one precedence rule (docs/architecture.md, "One state module"):
 *  - `red`, `mention` and `asks` come from /api/me (`counts`, `waits`) for every room;
 *  - the open room is newer for its own threads: their `bold`, `lastId`, `at` and `done` come from `Room`;
 *  - every other conversation comes from /api/me and the Inbox's threads.
 *  The same `server` object gives the same `facts` object. */
export function facts(server: Server): Facts {
  const known = built.get(server);
  if (known) return known;
  const rooms = new Map(server.me?.books.map((book) => [book.id, book]));
  const conversations = new Map<string, Conversation>();
  const at = (room: string, thread: string) => {
    const key = conversationKey(room, thread);
    let one = conversations.get(key);
    if (!one) conversations.set(key, (one = blank(room, thread)));
    return one;
  };
  for (const book of rooms.values()) {
    const main = at(book.id, "main");
    main.readId = book.read_id;
    main.lastId = Math.max(book.last_human_id, book.last_agent_id);
    main.bold = main.lastId > book.read_id;
    main.at = book.updated_at ?? 0;
    main.listed = true;
  }
  for (const thread of server.threads.values()) {
    const one = at(thread.book_id, thread.thread);
    one.lastId = thread.last?.id ?? 0;
    one.at = thread.ts;
    one.done =
      thread.done ||
      epicStatus({
        status: thread.status as Parameters<typeof epicStatus>[0]["status"],
        done: thread.done,
      }) === "done";
    one.listed = true;
  }
  for (const wait of server.me?.waits ?? []) {
    const one = at(wait.book_id, wait.thread);
    one.asks.push(wait);
    if (wait.ref.startsWith("m")) one.mention = true;
    if (wait.thread_dismissed) one.dismissed = true;
    if (!one.listed) one.at = Math.max(one.at, wait.ts);
  }
  // A wait that asks you something lists its thread before the Inbox's pages have it; an unread (u) one alone does not.
  for (const one of conversations.values())
    if (one.asks.some((wait) => !isUnreadWait(wait))) one.listed = true;
  for (const [room, threads] of Object.entries(countsOf(server.me)))
    for (const [thread, n] of Object.entries(threads)) {
      const one = at(room, thread);
      one.red = n;
      if (n > 0) one.bold = true;
    }
  const open = server.room;
  if (open) {
    const unread = new Set(open.unread ?? []),
      dismissed = new Set(open.dismissedThreads ?? []);
    const newest = new Map<string, { id: number; ts: number }>();
    for (const message of open.messages) {
      const was = newest.get(message.thread);
      newest.set(message.thread, {
        id: Math.max(was?.id ?? 0, message.id),
        ts: Math.max(was?.ts ?? 0, message.ts),
      });
    }
    const own = (thread: string) => {
      const one = at(open.id, thread);
      one.bold = unread.has(thread) || one.red > 0;
      one.lastId = Math.max(one.lastId, newest.get(thread)?.id ?? 0);
      if (dismissed.has(thread)) one.dismissed = true;
      one.listed = true;
      return one;
    };
    // As the room sidebar's rows (room-sidebar/inbox.ts): the newest of its loaded messages, `last` and `created`.
    for (const epic of open.epics) {
      const one = own(epic.id);
      one.at = Math.max(
        newest.get(epic.id)?.ts ?? 0,
        epic.last ?? 0,
        epic.created ?? 0,
      );
      one.done = epicStatus(epic) === "done";
    }
    for (const thread of unread) own(thread);
  }
  const out: Facts = { rooms, conversations };
  built.set(server, out);
  return out;
}
