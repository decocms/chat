import type { MeResult } from "../../../shared/schemas";
import { isUnreadWait } from "../../../shared/threadForYou";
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
  let readRevision = 0;
  let source: () => readonly Wait[] = () => [];
  /** Conversations an alert said are unread for you a moment ago ({t:"alert", unread:1}): their number shows with
   *  the chime, before /api/me counts them. `armed`: a "me" poke came after the alert, so the next /api/me read has
   *  the u row (src/book.ts writes it before that poke) and replaces the guess. */
  const arrived = new Map<
    string,
    { room: string; thread: string; armed: boolean }
  >();
  return {
    subscribe: overlay.subscribe,
    mark: overlay.mark,
    sync: overlay.sync,
    clear() {
      arrived.clear();
      overlay.clear();
    },
    /** An alert: the conversation (room, thread) is unread for you now. Its number shows at once. */
    arrive(room: string, thread: string) {
      const key = unreadKey(room, thread);
      if (arrived.has(key)) return;
      arrived.set(key, { room, thread, armed: false });
      overlay.touch();
    },
    /** A "me" poke came: what arrived before it is in the next /api/me read. */
    armArrived() {
      for (const one of arrived.values()) one.armed = true;
    },
    readRevision: () => readRevision,
    hasArmedArrival(room: string, thread: string) {
      const key = unreadKey(room, thread);
      return (
        arrived.get(key)?.armed === true &&
        !overlay.values().some((keys) => keys.has(key))
      );
    },
    /** /api/me answered (a read that began after the last poke) with these counts: they replace the armed guesses
     *  and the ones they already count. */
    settleArrived(counts: Record<string, Record<string, number>>) {
      let changed = false;
      for (const [key, one] of arrived)
        if (one.armed || counts[one.room]?.[one.thread]) {
          arrived.delete(key);
          changed = true;
        }
      if (changed) overlay.touch();
    },
    /** Where the server's waits are read from (the personal session). */
    source(read: () => readonly Wait[]) {
      source = read;
    },
    /** Hides the waits that match now. Nothing matches: a child that does nothing. */
    hide(match: (wait: Wait) => boolean): Child {
      const hidden = source().filter(match);
      if (hidden.some(isUnreadWait)) readRevision++;
      const keys = new Set(hidden.map(keyOf));
      return keys.size ? overlay.add(keys) : { settle() {} };
    },
    /** The conversation (room, thread) is read now: its number goes at once, whether its u wait is in the capped
     *  list or not, until /api/me comes back without it. */
    hideUnread(room: string, thread: string): Child {
      // Read now: an alert's guess for it goes too.
      readRevision++;
      arrived.delete(unreadKey(room, thread));
      return overlay.add(new Set([unreadKey(room, thread)]));
    },
    /** The counts as drawn: the server's numbers, with the conversations that arrived a moment ago (1 each) and
     *  without the ones read a moment ago. */
    applyCounts<C extends Record<string, Record<string, number>>>(
      counts: C,
    ): C {
      const hidden = new Set(overlay.values().flatMap((keys) => [...keys]));
      if (!hidden.size && !arrived.size) return counts;
      const out: Record<string, Record<string, number>> = {};
      for (const [room, threads] of Object.entries(counts))
        for (const [thread, n] of Object.entries(threads))
          if (!hidden.has(unreadKey(room, thread)))
            (out[room] ??= {})[thread] = n;
      for (const [key, { room, thread }] of arrived)
        if (!hidden.has(key) && !out[room]?.[thread])
          (out[room] ??= {})[thread] = 1;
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
 *  its own ask and the thread's ready-to-close. */
export const answers =
  (roomId: string, id: number, thread: string | null | undefined) =>
  (wait: Wait) =>
    wait.book_id === roomId &&
    (wait.ref === `m${id}` || readyToClose(wait, thread));
/** What your reply in `thread` (to `replyId`, if any) answers on the server (src/book.ts answeredHere): the replied
 *  message's ask, the asks of the thread, its news (u: writing there reads it, readInThread), and
 *  the thread's ready-to-close. */
export const answeredBy =
  (roomId: string, thread: string, replyId: number | undefined) =>
  (wait: Wait) =>
    wait.book_id === roomId &&
    ((replyId !== undefined &&
      (wait.ref === `m${replyId}` || wait.ref === `a${replyId}`)) ||
      (wait.thread === thread && /^[mu]/.test(wait.ref)) ||
      readyToClose(wait, thread));
