/**
 * Which rows of the chat pop in (Gimenes: the motion of a new row in the user center, `animate-row-arrive`). A row
 * arrives when it is newer than every row drawn before it in the same room and thread. These rows do not arrive:
 * - the rows of the first draw of a room or thread (also a switch to another one),
 * - older rows that history loads above (their ids are lower),
 * - a row drawn again (an edit, a receipt, a reaction: the same id),
 * - a folded row that takes one more message (its first message was drawn before),
 * - a batch of more than ARRIVAL_BATCH new rows at once (a catch-up after a reconnect, not a live append),
 * - the rows of the first live draw after the copy from IndexedDB (the messages since that copy was saved).
 * A row is known by its `key` (its id when it has none): your unsent message and the room's copy that replaces it
 * share a key (composer/outbox.ts), so the copy does not pop in again.
 * Pure bookkeeping, no state of Svelte: see() gives the same answer when it is called again with the same rows.
 */
export const ARRIVAL_BATCH = 3;
export type ArrivalRow = {
  id: number;
  key?: string | number;
  group?: readonly { id: number }[];
};
const first = (row: ArrivalRow) => row.group?.[0]?.id ?? row.id;
const keyOf = (row: ArrivalRow) => row.key ?? row.id;
export function createArrivals() {
  let scope: string | null = null,
    newest = -Infinity,
    wasLive = false;
  const fresh = new Set<string | number>();
  // The keys of the last draw: a row drawn before under the same key (your unsent message, then the room's copy of
  // it) does not arrive again, also when it was drawn without motion (restored after a reload).
  let drawn = new Set<string | number>();
  return {
    /**
     * The ids of `rows` that arrived after the first draw of `key`. `motion` false: none, and none later. `live`
     * false (the copy from IndexedDB): none; the first live draw after it gives none either.
     */
    see(
      key: string,
      rows: readonly ArrivalRow[],
      { motion = true, live = true }: { motion?: boolean; live?: boolean } = {},
    ): ReadonlySet<string | number> {
      const top = rows.reduce((value, row) => Math.max(value, first(row)), -1),
        settled = wasLive;
      wasLive = live;
      const before = drawn;
      drawn = new Set(rows.map(keyOf));
      if (key !== scope) {
        scope = key;
        newest = top;
        fresh.clear();
        return new Set();
      }
      const added = rows.filter(
        (row) => first(row) > newest && !before.has(keyOf(row)),
      );
      if (motion && live && settled && added.length <= ARRIVAL_BATCH)
        for (const row of added) fresh.add(keyOf(row));
      newest = Math.max(newest, top);
      if (!motion) fresh.clear();
      for (const id of fresh) if (!drawn.has(id)) fresh.delete(id);
      return new Set(fresh);
    },
  };
}
/**
 * The motion of a reaction chip after the chat first saw its message live (Gimenes, "R2"):
 * - `pop`: the emoji was not on the message then: the chip pops in, its emoji wobbles, its count rolls in.
 * - `from`: the count changed from this number to the count now (`seq` counts the changes). Up: the chip bumps and
 *   the number rolls up; down: the number rolls down, no bump.
 */
export type ChipMotion = {
  pop: boolean;
  from?: number;
  up?: boolean;
  seq: number;
  /** The last reaction of this emoji left: the chip stays while its number rolls down to 0, then folds away. */
  gone?: boolean;
  /** Where the chip was among the message's chips: a chip that leaves keeps its place while it folds. */
  at: number;
};
/**
 * The reaction chips that move, by message id and emoji. A chip of the copy from IndexedDB, of the first draw or of a
 * message that history loads does not. Reduced motion is CSS (`motion-reduce:`): a new chip fades, a count swaps.
 * Pure bookkeeping: see() gives the same answer when it is called again with the same rows.
 */
export function createChipArrivals() {
  let scope: string | null = null;
  const known = new Map<
    number,
    Map<string, { count: number; at: number; motion?: ChipMotion }>
  >();
  return {
    see(
      key: string,
      rows: readonly { id: number; reactions?: Record<string, string[]> }[],
      { live = true }: { live?: boolean } = {},
    ): ReadonlyMap<number, ReadonlyMap<string, ChipMotion>> {
      if (key !== scope) {
        scope = key;
        known.clear();
      }
      const moving = new Map<number, Map<string, ChipMotion>>();
      if (!live) return moving;
      for (const row of rows) {
        const counts = Object.entries(row.reactions ?? {}).filter(
          ([, who]) => who.length,
        );
        const seen = known.get(row.id);
        if (!seen) {
          known.set(
            row.id,
            new Map(
              counts.map(([emoji, who], at) => [
                emoji,
                { count: who.length, at },
              ]),
            ),
          );
          continue;
        }
        const present = new Set(counts.map(([emoji]) => emoji));
        // The last reaction of an emoji left: its number rolls down to 0 before the chip folds away.
        for (const [emoji, before] of seen)
          if (!present.has(emoji) && before.count > 0)
            seen.set(emoji, {
              count: 0,
              at: before.at,
              motion: {
                pop: false,
                from: before.count,
                up: false,
                gone: true,
                seq: (before.motion?.seq ?? 0) + 1,
                at: before.at,
              },
            });
        counts.forEach(([emoji, who], at) => {
          const count = who.length,
            before = seen.get(emoji);
          // New, or back after it left: it pops in (a new seq, so its parts start again).
          if (!before || before.count === 0)
            seen.set(emoji, {
              count,
              at,
              motion: {
                pop: true,
                seq: before?.motion ? before.motion.seq + 1 : 0,
                at,
              },
            });
          else if (before.count !== count)
            seen.set(emoji, {
              count,
              at,
              motion: {
                pop: before.motion?.pop ?? false,
                from: before.count,
                up: count > before.count,
                seq: (before.motion?.seq ?? 0) + 1,
                at,
              },
            });
          else if (before.at !== at) {
            before.at = at;
            if (before.motion) before.motion = { ...before.motion, at };
          }
        });
        for (const [emoji, { motion }] of seen)
          if (motion) {
            const chips = moving.get(row.id) ?? new Map<string, ChipMotion>();
            chips.set(emoji, motion);
            moving.set(row.id, chips);
          }
      }
      return moving;
    },
  };
}
/** Motion is on: the person did not ask the system for reduced motion. */
export const motionAllowed = () =>
  typeof window === "undefined" ||
  !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
