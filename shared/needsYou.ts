// "Precisa de você": the one number the tray, a room's tile, a folder and a thread show, from the waits (D1 `waits`,
// MeWait). Browser-safe. It counts per action, not per item: one reply in a thread answers its asks and mentions (m),
// the answers to your requests (r) and its ready-to-close (an urgent e) together (src/book.ts answeredHere), and
// opening it reads its news (u: new messages in a thread that is for you, shared/threadForYou.ts), so they count 1
// together; each task in review (t) and each question of your Claude (a, b) needs its own action and counts 1.
// A quiet thread of yours (e, neither ready nor stale: shared/threadWait.ts) never counts, else the number never goes
// to zero. A room = the sum of its threads; the tray = the sum of the rooms. Other unread messages are not counted
// here (a thread that is not for you shows only a dot).
// The server sends the same numbers for every wait, with no cap (src/rooms.ts waitCountsFor, NEEDS_YOU_SQL).
import { isThreadWait, urgentThreadWait } from "./threadWait";

export type NeedsYouWait = {
  book_id: string;
  thread: string;
  ref: string;
  text: string;
  author: string;
};
/** How many actions waits on you, per room, per thread: {room: {thread: n}}. Threads with 0 are left out. */
export type NeedsYouCounts = Record<string, Record<string, number>>;

/** A wait that counts at all: every m/r/u/t/a/b, and a thread wait only when it is urgent. */
const counts = (wait: Pick<NeedsYouWait, "ref" | "text" | "author">) =>
  isThreadWait(wait) ? urgentThreadWait(wait) : /^[mrutab]/.test(wait.ref);

/** The waits of one thread as one number: m + r + u + an urgent e count 1 together, each t, a and b counts 1. */
export function needsYou(
  waits: readonly Pick<NeedsYouWait, "ref" | "text" | "author">[],
) {
  let reply = 0,
    each = 0;
  for (const wait of waits) {
    if (!counts(wait)) continue;
    if (/^[tab]/.test(wait.ref)) each++;
    else reply = 1;
  }
  return reply + each;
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
