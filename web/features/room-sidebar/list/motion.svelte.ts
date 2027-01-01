import { untrack } from "svelte";
import type { RoomPill } from "../../list-pills/model";
import {
  heldPlace,
  heldRow,
  inboxDiff,
  withLeaving,
  type HeldRow,
  type InboxRow,
} from "../inbox";
import { pillRows } from "./facts";
import type { RoomThreads } from "./threads.svelte";
import type { InboxListProps } from "./types";

const LEAVE_MS = 200;
const reduced = () =>
  typeof matchMedia === "function" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;
const ids = (rows: readonly InboxRow[]) => rows.map((row) => row.epic.id);

type Leaving = { row: InboxRow; index: number };
type Drawn = { room: string; filter: RoomPill; rows: InboxRow[] };

/** The threads that left, each at its place in the pill's list as it was drawn. */
const placesOf = (left: readonly string[], rows: readonly InboxRow[]) =>
  left.flatMap((id): [string, Leaving][] => {
    const index = rows.findIndex((row) => row.epic.id === id);
    return index < 0 ? [] : [[id, { row: rows[index]!, index }]];
  });

/**
 * The rows of the pill. The open thread stays where it was drawn when it opened (heldPlace), read or not, in the pill
 * or not, until another one opens (Gui, thread 000df478).
 * Rows coming in and going out of the filter move as the agents list's rows (AgentRows.svelte): in with
 * animate-row-arrive, out with the grid rows to 0 and a fade (200 ms). A new filter, another room or the first draw
 * does not animate; prefers-reduced-motion turns all of it off.
 */
export function createPillRows(
  props: () => InboxListProps,
  threads: RoomThreads,
  pill: () => RoomPill,
) {
  let held: HeldRow = null,
    /** The list as last drawn (the effect below). */
    drawn: Drawn | null = null;
  function rowsNow() {
    const { room, thread, vb } = props(),
      all = threads.whole.rows,
      filter = pill();
    const rows = pillRows(all, filter, vb, thread);
    const same = drawn?.room === room.id && drawn.filter === filter;
    held = heldPlace(held, thread, same && drawn ? drawn.rows : []);
    return heldRow(rows, all, held);
  }
  const rows = $derived.by(rowsNow);
  let leaving = $state.raw<ReadonlyMap<string, Leaving>>(new Map()),
    fresh = $state.raw<ReadonlySet<string>>(new Set());
  const forget = (id: string) => {
    leaving = new Map([...leaving].filter(([other]) => other !== id));
  };
  function move(next: Drawn) {
    const before = drawn;
    drawn = next;
    if (!before || before.filter !== next.filter || before.room !== next.room) {
      leaving = new Map();
      fresh = new Set();
      return;
    }
    const { entered, left } = inboxDiff(ids(before.rows), ids(next.rows));
    if (entered.length) fresh = new Set(entered);
    if (!left.length || reduced()) return;
    const gone = placesOf(left, before.rows);
    for (const [id] of gone) setTimeout(() => forget(id), LEAVE_MS);
    leaving = new Map([...leaving, ...gone]);
  }
  $effect(() => {
    const next = { rows, filter: pill(), room: props().room.id };
    if (!threads.loading) untrack(() => move(next));
  });
  const shownNow = () => withLeaving(rows, leaving);
  const shown = $derived.by(shownNow);
  return {
    get rows() {
      return rows;
    },
    /** With the rows that go out. */
    get shown() {
      return shown;
    },
    isLeaving: (id: string) => leaving.has(id),
    isFresh: (id: string) => fresh.has(id),
  };
}
