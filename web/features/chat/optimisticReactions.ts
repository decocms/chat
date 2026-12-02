import { derived, writable } from "svelte/store";
import type { CommandOutcome, RoomCommand } from "../../../shared/commands";
import type { ChatMessage } from "../../app/chatTypes";
import {
  attempt,
  createOverlay,
  systemClock,
  transaction,
  type Clock,
} from "../optimistic";
import {
  answers,
  optimisticWaits,
  type OptimisticWaits,
} from "../waits/optimistic";
/**
 * Optimistic reactions (optimistic/index.ts): a click changes your reaction at once. The room's `react` is a toggle,
 * so clicks on one chip coalesce: one toggle is in flight at a time, and when it is answered ok another goes only if
 * you changed your mind meanwhile (the last click wins). Each toggle is one transaction: the chip and, when it adds
 * your reaction, the waits it answers. A refused one rolls both back and shakes the chip.
 */
type Reaction = {
  key: string;
  room: string;
  id: number;
  emoji: string;
  want: boolean;
  /** Its toggle's place: one answered later makes it obsolete. */
  seq: number;
};
type Line = { base: boolean; inflight: Reaction | null; want: boolean };
/** How long a refused chip shakes (its class stays on for this long). */
export const REACTION_SHAKE_MS = 600;
const keyOf = (roomId: string, id: number, emoji: string) =>
  `${roomId}\n${id}\n${emoji}`;
const has = (
  reactions: Record<string, string[]> | null | undefined,
  emoji: string,
  me: string,
) => !!reactions?.[emoji]?.includes(me);
type Message = Pick<ChatMessage, "id" | "reactions" | "thread">;
type Request = (command: RoomCommand) => Promise<CommandOutcome>;

export function createOptimisticReactions(
  clock: Clock = systemClock,
  waits: Pick<OptimisticWaits, "hide"> = optimisticWaits,
) {
  /** The room's copy of each key's message, as the chat last drew it, and whose it is. */
  const known = new Map<string, boolean>();
  /** The last toggle answered ok of each key. */
  const answered = new Map<string, number>();
  let sequence = 0;
  const overlay = createOverlay<Reaction>({
    clock,
    confirmed: (r) =>
      known.get(r.key) === r.want || (answered.get(r.key) ?? 0) > r.seq,
  });
  const lines = new Map<string, Line>();
  const failed = writable(new Map<string, unknown>());
  const failedNow = new Map<string, unknown>();
  const publishFailed = () => failed.set(new Map(failedNow));
  function shake(key: string) {
    if (failedNow.has(key)) clock.cancel(failedNow.get(key));
    failedNow.set(
      key,
      clock.schedule(() => {
        failedNow.delete(key);
        publishFailed();
      }, REACTION_SHAKE_MS),
    );
    publishFailed();
  }
  async function send(
    line: Line,
    r: Omit<Reaction, "want" | "seq">,
    thread: string | null | undefined,
    request: Request,
  ) {
    const value = { ...r, want: line.want, seq: ++sequence };
    line.inflight = value;
    const tx = transaction(
      overlay.add(value),
      // Adding your reaction answers what waits on you for it (src/book.ts reactedHere).
      line.want ? waits.hide(answers(r.room, r.id, thread)) : undefined,
    );
    const { outcome } = await attempt(() =>
      request({ t: "react", id: r.id, emoji: r.emoji }),
    );
    if (lines.get(r.key) !== line) return tx.settle(outcome);
    line.inflight = null;
    if (outcome === "ok") {
      answered.set(r.key, value.seq);
      line.base = !line.base;
      // Changed your mind while it went: one more toggle, so the room ends where you clicked last.
      if (line.want !== line.base) void send(line, r, thread, request);
    }
    if (!line.inflight) lines.delete(r.key);
    tx.settle(outcome);
    if (outcome === "refused") shake(r.key);
  }
  const pending = derived(overlay, () => {
    const wants = new Map<string, boolean>();
    for (const r of overlay.values()) wants.set(r.key, r.want);
    return wants;
  });
  const state = derived([pending, failed], ([pending, failed]) => ({
    pending: pending as ReadonlyMap<string, boolean>,
    failed: new Set(failed.keys()) as ReadonlySet<string>,
  }));
  return {
    subscribe: state.subscribe,
    key: keyOf,
    /** Toggles your `emoji` on the message as drawn (with its overlay): the chat changes at once. */
    toggle(
      roomId: string,
      message: Message,
      emoji: string,
      me: string,
      request: Request,
    ) {
      if (message.id <= 0) return;
      // Without your email the chip cannot be drawn as yours: the plain toggle.
      if (!me) return void request({ t: "react", id: message.id, emoji });
      const key = keyOf(roomId, message.id, emoji);
      const want = !has(message.reactions, emoji, me);
      const line = lines.get(key);
      if (line?.inflight) {
        // Coalesced: the toggle in flight is drawn as your last click; its answer decides if another goes.
        line.want = line.inflight.want = want;
        return overlay.touch();
      }
      const next: Line = { base: !want, inflight: null, want };
      lines.set(key, next);
      void send(
        next,
        { key, room: roomId, id: message.id, emoji },
        message.thread,
        request,
      );
    },
    /** The room's copy of a room's messages (each draw): answered keys it confirms go. */
    sync(
      roomId: string,
      messages: readonly Pick<ChatMessage, "id" | "reactions">[],
      me: string,
    ) {
      for (const r of overlay.values()) {
        if (r.room !== roomId) continue;
        const message = messages.find((one) => one.id === r.id);
        if (message) known.set(r.key, has(message.reactions, r.emoji, me));
      }
      overlay.sync();
    },
    /** The rows with your pending reactions over the room's copy. */
    apply<T extends Pick<ChatMessage, "id" | "reactions">>(
      roomId: string,
      rows: readonly T[],
      me: string,
      /** The store's `pending`: passed so a draw depends on it. */
      _pending?: ReadonlyMap<string, boolean>,
    ): T[] {
      const drawn = overlay.values().filter((r) => r.room === roomId);
      if (!drawn.length) return rows as T[];
      return rows.map((row) => {
        let reactions = row.reactions;
        for (const r of drawn) {
          if (r.id !== row.id) continue;
          const list = reactions?.[r.emoji] ?? [];
          if (list.includes(me) === r.want) continue;
          reactions = {
            ...reactions,
            [r.emoji]: r.want
              ? [...list, me]
              : list.filter((who) => who !== me),
          };
        }
        return reactions === row.reactions ? row : { ...row, reactions };
      });
    },
    /** Forgets everything (sign-out, tests). */
    clear() {
      lines.clear();
      known.clear();
      answered.clear();
      overlay.clear();
      for (const timer of failedNow.values()) clock.cancel(timer);
      failedNow.clear();
      publishFailed();
    },
  };
}
export type OptimisticReactions = ReturnType<typeof createOptimisticReactions>;
/** The app's one overlay: every chat and toolbar of this tab shares it. */
export const optimisticReactions = createOptimisticReactions();
