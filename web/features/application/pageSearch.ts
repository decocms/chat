import type { ListFilter } from "../list-pills/model";

/** Pages in a row with no row for the pill, after which the list stops. */
export const DRY_PAGES = 10;
/** A pill can hide every row of a page, so the list goes on to the next one until the screen is full or the pages end.
 *  After DRY_PAGES pages in a row with no new row it stops, and "Mostrar mais" goes on. */
export function createPageSearch() {
  let asked: { rows: number; filter: ListFilter } | null = null,
    dry = 0;
  return {
    /** What the foot asks for now, with this many rows drawn. */
    next(rows: number, filter: ListFilter): "page" | "long" | "stop" {
      dry = asked?.filter === filter && rows <= asked.rows ? dry + 1 : 0;
      asked = { rows, filter };
      return dry >= DRY_PAGES ? "stop" : dry ? "long" : "page";
    },
    /** "Mostrar mais": the count starts again. */
    goOn() {
      asked = null;
    },
  };
}
