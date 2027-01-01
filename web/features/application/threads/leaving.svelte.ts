import { untrack } from "svelte";
import { inboxDiff } from "../../room-sidebar/inbox";
import type { ThreadInboxRow } from "../threadInbox";

const LEAVE_MS = 200;
const reduced = () =>
  typeof matchMedia === "function" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;

/** `closing`: false on the frame it is drawn again (full height), true from the next frame (collapsing), so the
 *  transition runs whether the row kept its element or got a new one. */
type Leaving = { row: ThreadInboxRow; index: number; closing: boolean };
/** The rows drawn before that are not in the list now, each with the place it had. */
function goneRows(
  before: readonly ThreadInboxRow[],
  now: readonly ThreadInboxRow[],
) {
  const { left } = inboxDiff(
    before.map((row) => row.key),
    now.map((row) => row.key),
  );
  return left.flatMap((key): Leaving[] => {
    const index = before.findIndex((row) => row.key === key);
    return index < 0 ? [] : [{ row: before[index]!, index, closing: false }];
  });
}
/** The list with the rows that leave still in their places. */
function withLeaving(
  rows: readonly ThreadInboxRow[],
  leaving: readonly Leaving[],
) {
  const out = rows.filter(
    (row) => !leaving.some((entry) => entry.row.key === row.key),
  );
  for (const { row, index } of [...leaving].sort((a, b) => a.index - b.index))
    out.splice(Math.min(index, out.length), 0, row);
  return out;
}

/** A row that leaves (its thread marked done) goes out as the room sidebar's rows do (InboxList): the grid row to 0
 *  and a fade, 200 ms, in its place; then it is gone. The rows under it close up with the collapse; a row that
 *  moves (a new message took it to the top) slides there (slideRows). prefers-reduced-motion: it goes at once. */
export class LeavingRows {
  #leaving = $state.raw<readonly Leaving[]>([]);
  #rows: () => readonly ThreadInboxRow[];
  #open = $derived.by(() => this.#rows().filter((row) => !row.done));
  #drawn: readonly ThreadInboxRow[] | null = null;
  shown = $derived.by(() => withLeaving(this.#open, this.#leaving));
  /** `rows`: a done one is out of the list. `loading`: the list shows its skeleton, so no row leaves. */
  constructor(rows: () => readonly ThreadInboxRow[], loading: () => boolean) {
    this.#rows = rows;
    // Before the DOM updates ($effect.pre): the row that left is still drawn in the same update, now collapsing, so
    // its element is kept and its grid rows and opacity transition (after the update it would be a new element).
    $effect.pre(() => {
      const now = this.#open;
      if (!loading()) untrack(() => this.#next(now));
    });
  }
  has(key: string) {
    return this.#leaving.some((entry) => entry.row.key === key);
  }
  closing(key: string) {
    return this.#leaving.some(
      (entry) => entry.row.key === key && entry.closing,
    );
  }
  #next(now: readonly ThreadInboxRow[]) {
    const before = this.#drawn;
    this.#drawn = now;
    if (!before || reduced()) return;
    const gone = goneRows(before, now);
    if (!gone.length) return;
    for (const { row } of gone) {
      requestAnimationFrame(() =>
        requestAnimationFrame(() => this.#collapse(row.key)),
      );
      setTimeout(() => this.#remove(row.key), LEAVE_MS + 50);
    }
    // A row that left again before its last exit ended starts over.
    this.#leaving = [
      ...this.#leaving.filter(
        (entry) => !gone.some((one) => one.row.key === entry.row.key),
      ),
      ...gone,
    ];
  }
  #collapse(key: string) {
    this.#leaving = this.#leaving.map((entry) =>
      entry.row.key === key ? { ...entry, closing: true } : entry,
    );
  }
  #remove(key: string) {
    this.#leaving = this.#leaving.filter((entry) => entry.row.key !== key);
  }
}
