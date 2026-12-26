// The sizes and choices of the short read_room (src/book.ts agentRead). Every read used to carry the doc and the tasks
// of each thread of the room: 326k characters with no new message (room c44901f1a048, Dec 2026), and a client that
// clips a long output hid the new message. Now only the threads with news come whole.

/** All the messages of one read, as JSON. The first one always comes, whole, also when it is longer. */
export const READ_MESSAGE_CHARS = 20_000;
/** The threads with news that come with doc, tasks and context in one read, as JSON. The first one always comes. */
export const READ_THREAD_CHARS = 40_000;
/** The earlier messages of a thread that come as context, and how much of each. */
export const READ_CONTEXT = 15;
export const READ_CONTEXT_CHARS = 700;
/** The same for the one thread asked with epic_id. */
export const READ_FOCUS_CHARS = 4_000;
/** The other open threads: a line for those that spoke in the last days, at most this many. */
export const READ_INDEX_DAYS = 7;
export const READ_INDEX_MAX = 30;

const size = (x: unknown) => JSON.stringify(x).length;

/** The items from the start that fit in `budget` characters, never fewer than one. It stops at the first that does
 *  not fit: a read cursor can only move over what came. */
export function fitFirst<T>(items: readonly T[], budget: number): T[] {
  let used = 0;
  const end = items.findIndex((x, i) => (used += size(x)) > budget && i > 0);
  return end < 0 ? [...items] : items.slice(0, end);
}

/** The items that fit in `budget`, in order: the first always, then each later one that still fits. */
export function fitAny<T>(items: readonly T[], budget: number): T[] {
  let used = 0;
  return items.filter((x, i) => {
    const n = size(x);
    if (i > 0 && used + n > budget) return false;
    used += n;
    return true;
  });
}

/** What the index reads of a thread (Book.epics). */
type IndexThread = {
  id: string;
  title: string;
  status: string;
  done: boolean;
  last: number;
  from_msg?: number | null;
  answer?: boolean;
  flags?: string[];
  tasks: { id: string; title: string; flags?: string[] }[];
};

/** One line for each thread that did not come whole, and the count of the rest. Always a line: a thread that this read
 *  names (`named`), one that starts from a message it names (`messages`), and one whose question waits for its answer.
 *  `recent: false` (a read of one thread) leaves out the ones that are only recent. */
export function threadIndex(
  threads: readonly IndexThread[],
  o: {
    now: number;
    recent: boolean;
    named: ReadonlySet<string>;
    messages: ReadonlySet<number>;
    unanswered: (id: string) => boolean;
    news: ReadonlyMap<string, number>;
  },
) {
  const must = (e: IndexThread) =>
    o.named.has(e.id) ||
    (!!e.from_msg && o.messages.has(e.from_msg)) ||
    (!e.done && o.unanswered(e.id));
  const recent = new Set(
    o.recent
      ? threads
          .filter((e) => !e.done && e.last > o.now - READ_INDEX_DAYS * 864e5)
          .sort((a, b) => b.last - a.last)
          .slice(0, READ_INDEX_MAX)
          .map((e) => e.id)
      : [],
  );
  const shown = threads
    .filter((e) => must(e) || recent.has(e.id))
    .sort((a, b) => b.last - a.last);
  const ids = new Set(shown.map((e) => e.id));
  const rest = threads.filter((e) => !ids.has(e.id));
  const open = rest.filter((e) => !e.done);
  const flagged = open.filter(
    (e) => e.flags?.length || e.tasks.some((t) => t.flags?.length),
  );
  return {
    lines: shown.map((e) => {
      const tasks = e.tasks.filter((t) => t.flags?.length);
      return {
        id: e.id,
        title: e.title,
        status: e.status,
        // A thread with news whose doc did not fit: how many of its messages are in this read.
        new_messages: o.news.get(e.id),
        // An agent finds the thread of a message (the one its `ack` opened) by this.
        from_message_id: e.from_msg ?? undefined,
        answer: e.answer || undefined,
        unanswered: o.unanswered(e.id) || undefined,
        vibe_notes: e.flags,
        task_notes: tasks.length
          ? tasks.map((t) => ({
              id: t.id,
              title: t.title,
              vibe_notes: t.flags,
            }))
          : undefined,
      };
    }),
    left_out: {
      open: open.length,
      done: rest.length - open.length,
      // Their @vibe notes are not in this read: read those threads with epic_id.
      with_vibe_notes: flagged.length ? flagged.map((e) => e.id) : undefined,
    },
  };
}
