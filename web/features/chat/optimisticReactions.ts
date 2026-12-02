import { writable, type Readable } from "svelte/store";
import type { CommandOutcome, RoomCommand } from "../../../shared/commands";
import type { ChatMessage } from "../../app/chatTypes";
import { optimisticWaits, type OptimisticWaits } from "../waits/optimistic";
/**
 * Optimistic reactions: a click on a chip (or a quick reaction) changes your reaction at once, so the chip pops,
 * bumps or rolls (arrivals.ts) before the room answers. Each (room, message, emoji) that waits on the room keeps what
 * you want (`want`: your reaction is there or not) over the room's copy, until the room's "reactions" event says the
 * same. The room's `react` command is a toggle: one toggle is in flight at a time, and when it is answered another
 * goes only if you changed your mind meanwhile (the last click wins; two fast clicks send nothing twice). A refused
 * or lost toggle drops the overlay, so the chip goes back to the room's copy (its number rolls back) and shakes.
 */
export type ReactionPending = {
  /** Your reaction is there (true) or not (false), as you last clicked. */
  want: boolean;
  /** Your reaction in the room after the toggles that were answered ok. */
  base: boolean;
  inflight: boolean;
};
export type ReactionClock = {
  schedule(fn: () => void, ms: number): unknown;
  cancel(handle: unknown): void;
};
/** How long an answered toggle waits for the room's event before the overlay goes (the room's copy is the truth). */
export const REACTION_CONFIRM_MS = 10_000;
/** How long a failed chip shakes (its class stays on for this long). */
export const REACTION_SHAKE_MS = 600;
const keyOf = (roomId: string, id: number, emoji: string) =>
  JSON.stringify([roomId, id, emoji]);
const has = (
  reactions: Record<string, string[]> | null | undefined,
  emoji: string,
  me: string,
) => !!reactions?.[emoji]?.includes(me);

export function createOptimisticReactions(
  clock: ReactionClock = {
    schedule: (fn, ms) => setTimeout(fn, ms),
    cancel: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  },
  waits: Pick<OptimisticWaits, "hide"> = optimisticWaits,
) {
  const pending = new Map<string, ReactionPending>();
  const timers = new Map<string, unknown>();
  /** The room's copy of each message with a pending key, as the chat last drew it. */
  const known = new Map<string, Record<string, string[]> | null | undefined>();
  // The keys whose toggle just failed (each shakes for REACTION_SHAKE_MS): a dropped socket fails several at once.
  const failed = new Map<string, symbol>();
  const state = writable<{
    pending: ReadonlyMap<string, ReactionPending>;
    failed: ReadonlySet<string>;
  }>({ pending, failed: new Set() });
  const publish = () =>
    state.set({ pending: new Map(pending), failed: new Set(failed.keys()) });
  const stopTimer = (key: string) => {
    if (timers.has(key)) clock.cancel(timers.get(key));
    timers.delete(key);
  };
  function drop(key: string) {
    stopTimer(key);
    pending.delete(key);
    known.delete(key);
  }
  /** The room's copy says what you want and nothing is in flight: the overlay is done. */
  function settled(key: string, emoji: string, me: string) {
    const entry = pending.get(key);
    if (!entry || entry.inflight || !known.has(key)) return false;
    return has(known.get(key), emoji, me) === entry.want;
  }
  function send(
    key: string,
    roomId: string,
    id: number,
    emoji: string,
    me: string,
    request: (command: RoomCommand) => Promise<CommandOutcome>,
  ) {
    const entry = pending.get(key);
    if (!entry) return;
    entry.inflight = true;
    stopTimer(key);
    // Adding a reaction answers the message's wait on you (src/book.ts reactedHere): it goes at once, and comes back
    // if the toggle fails (waits/optimistic.ts). Taking a reaction off shows nothing again.
    const hidden = entry.base
      ? null
      : waits.hide((wait) => wait.book_id === roomId && wait.ref === `m${id}`);
    const fail = () => {
      hidden?.rollback();
      if (pending.get(key) !== entry) return;
      drop(key);
      const mark = Symbol();
      failed.set(key, mark);
      publish();
      clock.schedule(() => {
        if (failed.get(key) !== mark) return;
        failed.delete(key);
        publish();
      }, REACTION_SHAKE_MS);
    };
    let outcome: Promise<CommandOutcome>;
    try {
      outcome = request({ t: "react", id, emoji });
    } catch {
      fail();
      return;
    }
    outcome.then(
      (result) => {
        if (!result.ok) return fail();
        hidden?.confirm();
        if (pending.get(key) !== entry) return;
        entry.inflight = false;
        entry.base = !entry.base;
        // Changed your mind while it went: one more toggle, so the room ends where you clicked last.
        if (entry.want !== entry.base)
          return send(key, roomId, id, emoji, me, request);
        if (settled(key, emoji, me)) {
          drop(key);
          publish();
          return;
        }
        timers.set(
          key,
          clock.schedule(() => {
            if (pending.get(key) !== entry || entry.inflight) return;
            drop(key);
            publish();
          }, REACTION_CONFIRM_MS),
        );
        publish();
      },
      () => fail(),
    );
  }
  return {
    subscribe: state.subscribe as Readable<{
      pending: ReadonlyMap<string, ReactionPending>;
      failed: ReadonlySet<string>;
    }>["subscribe"],
    key: keyOf,
    /** Toggles your `emoji` on the message as drawn (with its overlay): the chat changes at once. */
    toggle(
      roomId: string,
      message: Pick<ChatMessage, "id" | "reactions">,
      emoji: string,
      me: string,
      request: (command: RoomCommand) => Promise<CommandOutcome>,
    ) {
      if (message.id <= 0) return;
      // Without your email the chip cannot be drawn as yours: the plain toggle, as before.
      if (!me) {
        void request({ t: "react", id: message.id, emoji });
        return;
      }
      const key = keyOf(roomId, message.id, emoji);
      const shown = has(message.reactions, emoji, me);
      const entry = pending.get(key);
      if (entry) {
        entry.want = !shown;
        // Back where the room is after its answered toggles, and nothing in flight: nothing to send.
        if (!entry.inflight && entry.want !== entry.base)
          send(key, roomId, message.id, emoji, me, request);
        publish();
        return;
      }
      pending.set(key, { want: !shown, base: shown, inflight: false });
      publish();
      send(key, roomId, message.id, emoji, me, request);
    },
    /** The room's copy of a room's messages (each draw): a key whose copy says what you want is confirmed. */
    sync(
      roomId: string,
      messages: readonly Pick<ChatMessage, "id" | "reactions">[],
      me: string,
    ) {
      let changed = false;
      for (const [key] of pending) {
        const [room, id, emoji] = JSON.parse(key) as [string, number, string];
        if (room !== roomId) continue;
        const message = messages.find((one) => one.id === id);
        if (!message) continue;
        known.set(key, message.reactions);
        if (settled(key, emoji, me)) {
          drop(key);
          changed = true;
        }
      }
      if (changed) publish();
    },
    /** The rows with your pending reactions over the room's copy. */
    apply<T extends Pick<ChatMessage, "id" | "reactions">>(
      roomId: string,
      rows: readonly T[],
      me: string,
      overlay: ReadonlyMap<string, ReactionPending>,
    ): T[] {
      if (!overlay.size) return rows as T[];
      return rows.map((row) => {
        let reactions = row.reactions;
        for (const [key, entry] of overlay) {
          const [room, id, emoji] = JSON.parse(key) as [string, number, string];
          if (room !== roomId || id !== row.id) continue;
          const list = reactions?.[emoji] ?? [];
          if (list.includes(me) === entry.want) continue;
          reactions = {
            ...reactions,
            [emoji]: entry.want
              ? [...list, me]
              : list.filter((who) => who !== me),
          };
        }
        return reactions === row.reactions ? row : { ...row, reactions };
      });
    },
    /** Forgets everything (sign-out, tests). */
    clear() {
      for (const key of [...pending.keys()]) drop(key);
      failed.clear();
      publish();
    },
  };
}
export type OptimisticReactions = ReturnType<typeof createOptimisticReactions>;
/** The app's one overlay: every chat and toolbar of this tab shares it. */
export const optimisticReactions = createOptimisticReactions();
