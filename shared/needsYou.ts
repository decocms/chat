// "Precisa de você": the one number the tray, a room's tile, a folder and a thread show, from the waits (D1 `waits`,
// MeWait). Browser-safe. Notification = unread (Gimenes, 04/12): it counts the conversations unread for you (u, one
// per conversation: shared/threadForYou.ts, written by the room, src/book.ts pingUnread), 1 each. What waits on you to
// act (t, a, b, e) is in "Pra fazer", and a mention (m) still goes to MCP `pending` and the e-mail, not to the number.
// A room = the sum of its threads; the tray = the sum of the rooms. A conversation unread but not for you is bold.
// The server sends the same numbers for every wait, with no cap (src/rooms.ts waitCountsFor, NEEDS_YOU_SQL).
import { isSmartInboxId } from "./dm";
import { isUnreadWait } from "./threadForYou";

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
