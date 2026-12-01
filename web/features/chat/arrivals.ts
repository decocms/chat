/**
 * Which rows of the chat pop in (Gimenes: the motion of a new row in the user center, `animate-row-arrive`). A row
 * arrives when it is newer than every row drawn before it in the same room and thread. These rows do not arrive:
 * - the rows of the first draw of a room or thread (also a switch to another one),
 * - older rows that history loads above (their ids are lower),
 * - a row drawn again (an edit, a receipt, a reaction: the same id),
 * - a folded row that takes one more message (its first message was drawn before),
 * - a batch of more than ARRIVAL_BATCH new rows at once (a catch-up after a reconnect, not a live append),
 * - the rows of the first live draw after the copy from IndexedDB (the messages since that copy was saved).
 * Pure bookkeeping, no state of Svelte: see() gives the same answer when it is called again with the same rows.
 */
export const ARRIVAL_BATCH = 3;
export type ArrivalRow = { id: number; group?: readonly { id: number }[] };
const first = (row: ArrivalRow) => row.group?.[0]?.id ?? row.id;
export function createArrivals() {
  let scope: string | null = null,
    newest = -Infinity,
    wasLive = false;
  const fresh = new Set<number>();
  return {
    /**
     * The ids of `rows` that arrived after the first draw of `key`. `motion` false: none, and none later. `live`
     * false (the copy from IndexedDB): none; the first live draw after it gives none either.
     */
    see(
      key: string,
      rows: readonly ArrivalRow[],
      { motion = true, live = true }: { motion?: boolean; live?: boolean } = {},
    ): ReadonlySet<number> {
      const top = rows.reduce((value, row) => Math.max(value, first(row)), -1),
        settled = wasLive;
      wasLive = live;
      if (key !== scope) {
        scope = key;
        newest = top;
        fresh.clear();
        return new Set();
      }
      const added = rows.filter((row) => first(row) > newest);
      if (motion && live && settled && added.length <= ARRIVAL_BATCH)
        for (const row of added) fresh.add(row.id);
      newest = Math.max(newest, top);
      if (!motion) fresh.clear();
      const shown = new Set(rows.map((row) => row.id));
      for (const id of fresh) if (!shown.has(id)) fresh.delete(id);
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
    Map<string, { count: number; motion?: ChipMotion }>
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
              counts.map(([emoji, who]) => [emoji, { count: who.length }]),
            ),
          );
          continue;
        }
        const present = new Set(counts.map(([emoji]) => emoji));
        // A chip that left: if its emoji comes back, it pops in again.
        for (const emoji of seen.keys())
          if (!present.has(emoji)) seen.delete(emoji);
        for (const [emoji, who] of counts) {
          const count = who.length,
            before = seen.get(emoji);
          if (!before)
            seen.set(emoji, { count, motion: { pop: true, seq: 0 } });
          else if (before.count !== count)
            seen.set(emoji, {
              count,
              motion: {
                pop: before.motion?.pop ?? false,
                from: before.count,
                up: count > before.count,
                seq: (before.motion?.seq ?? 0) + 1,
              },
            });
          const motion = seen.get(emoji)?.motion;
          if (motion) {
            const chips = moving.get(row.id) ?? new Map<string, ChipMotion>();
            chips.set(emoji, motion);
            moving.set(row.id, chips);
          }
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
