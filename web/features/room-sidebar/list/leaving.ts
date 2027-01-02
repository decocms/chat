import type { InboxRow } from "../inbox";

/** A thread that left the pill, and its place in the list as it was drawn. */
export type Leaving = { row: InboxRow; index: number };
/** The threads that go out now, by id. Each change is a new map. */
export type LeavingRows = ReadonlyMap<string, Leaving>;

export const noneLeaving = (): LeavingRows => new Map();
export const withoutRow = (leaving: LeavingRows, id: string): LeavingRows =>
  new Map([...leaving].filter(([other]) => other !== id));
/** With the threads that left now, each at its place in `rows`. */
export const withGone = (
  leaving: LeavingRows,
  gone: readonly string[],
  rows: readonly InboxRow[],
): LeavingRows =>
  new Map([
    ...leaving,
    ...gone.flatMap((id): [string, Leaving][] => {
      const index = rows.findIndex((row) => row.epic.id === id);
      return index < 0 ? [] : [[id, { row: rows[index]!, index }]];
    }),
  ]);
export const idSet = (ids: readonly string[] = []) => new Set(ids);
