import type { MeResult } from "../../../shared/schemas";
import type { ClientClock } from "../../lib/client/clock";
import { createOverlay, type Child } from "../optimistic";
type Wait = MeResult["waits"][number];
/**
 * Optimistic waits: what waits on you (the orange message, the red number, the Inbox row) goes at once when you act
 * on it, before the server answers (optimistic/index.ts). Each `hide` takes the waits that match it now (a wait that
 * comes later stays) out of /api/me's copy, as one child of the action's transaction.
 */
const keyOf = (wait: Pick<Wait, "book_id" | "ref">) =>
  `${wait.book_id}/${wait.ref}`;
/** A conversation read a moment ago (room, thread): its u wait, listed or not (the list has a cap, the counts not). */
const unreadKey = (room: string, thread: string) => `${room}/u${thread}`;
export function createOptimisticWaits(clock?: ClientClock) {
  const overlay = createOverlay<Set<string>>({ clock });
  let source: () => readonly Wait[] = () => [];
  return {
    subscribe: overlay.subscribe,
    mark: overlay.mark,
    sync: overlay.sync,
    clear: overlay.clear,
    /** Where the server's waits are read from (the personal session). */
    source(read: () => readonly Wait[]) {
      source = read;
    },
    /** Hides the waits that match now. Nothing matches: a child that does nothing. */
    hide(match: (wait: Wait) => boolean): Child {
      const keys = new Set(source().filter(match).map(keyOf));
      return keys.size ? overlay.add(keys) : { settle() {} };
    },
    /** The conversation (room, thread) is read now: its number goes at once, whether its u wait is in the capped
     *  list or not, until /api/me comes back without it. */
    hideUnread(room: string, thread: string): Child {
      return overlay.add(new Set([unreadKey(room, thread)]));
    },
    /** The counts as drawn: the server's numbers without the conversations read a moment ago. */
    applyCounts<C extends Record<string, Record<string, number>>>(
      counts: C,
    ): C {
      const hidden = new Set(overlay.values().flatMap((keys) => [...keys]));
      if (!hidden.size) return counts;
      const out: Record<string, Record<string, number>> = {};
      for (const [room, threads] of Object.entries(counts))
        for (const [thread, n] of Object.entries(threads))
          if (!hidden.has(unreadKey(room, thread)))
            (out[room] ??= {})[thread] = n;
      return out as C;
    },
    /** The waits as drawn: the server's copy without the hidden ones. */
    apply<T extends Pick<Wait, "book_id" | "ref">>(waits: readonly T[]): T[] {
      const hidden = new Set(overlay.values().flatMap((keys) => [...keys]));
      return hidden.size
        ? waits.filter((wait) => !hidden.has(keyOf(wait)))
        : (waits as T[]);
    },
  };
}
export type OptimisticWaits = ReturnType<typeof createOptimisticWaits>;
/** The app's one overlay: the personal session draws /api/me's waits through it. */
export const optimisticWaits = createOptimisticWaits();
/** The thread's "ready to close" wait (e<thread>, review|…): a person's reply or reaction there clears it. */
const readyToClose = (wait: Wait, thread: string | null | undefined) =>
  wait.ref === `e${thread}` && wait.text.startsWith("review|");
/** What a reaction to, or an answer of, message `id` in `thread` answers on the server (src/book.ts reactedHere):
 *  its own ask, the answers to your Home requests in the same thread, and the thread's ready-to-close. */
export const answers =
  (roomId: string, id: number, thread: string | null | undefined) =>
  (wait: Wait) =>
    wait.book_id === roomId &&
    (wait.ref === `m${id}` ||
      (wait.ref.startsWith("r") && wait.thread === thread) ||
      readyToClose(wait, thread));
/** What your reply in `thread` (to `replyId`, if any) answers on the server (src/book.ts answeredHere): the replied
 *  message's ask, the asks and routed replies of the thread, its news (u: writing there reads it, readInThread), and
 *  the thread's ready-to-close. */
export const answeredBy =
  (roomId: string, thread: string, replyId: number | undefined) =>
  (wait: Wait) =>
    wait.book_id === roomId &&
    ((replyId !== undefined &&
      (wait.ref === `m${replyId}` || wait.ref === `a${replyId}`)) ||
      (wait.thread === thread && /^[mru]/.test(wait.ref)) ||
      readyToClose(wait, thread));
