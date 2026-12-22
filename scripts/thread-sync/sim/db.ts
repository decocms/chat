// The saved copy in memory, with the transaction rule of IndexedDB: all the writes of a plan, or none.
import { noAccess, plan, type SavedReader, type Write } from "../core/saved";
import type {
  Access,
  Config,
  Key,
  ListRow,
  SavedWindow,
  TxOp,
  TxResult,
} from "../core/types";

export function createDb<M extends { id: number }>(
  rules: Pick<Config<M>, "size" | "snippet" | "keep">,
) {
  let access: Access = noAccess();
  const rows = new Map<Key, ListRow>();
  const windows = new Map<Key, SavedWindow<M>>();
  const reader: SavedReader<M> = {
    access: () => access,
    row: (key) => rows.get(key),
    window: (key) => windows.get(key),
    rows: () => rows.values(),
    windows: () => windows.entries(),
  };
  function apply(write: Write<M>) {
    if (write.t === "access") access = write.access;
    else if (write.t === "clear") {
      rows.clear();
      windows.clear();
    } else if (write.t === "row") {
      if (write.row) rows.set(write.key, write.row);
      else rows.delete(write.key);
    } else if (write.window) windows.set(write.key, write.window);
    else windows.delete(write.key);
  }
  return {
    access: () => access,
    rows: rows as ReadonlyMap<Key, ListRow>,
    windows: windows as ReadonlyMap<Key, SavedWindow<M>>,
    run(op: TxOp<M>): TxResult<M> {
      const { writes, result } = plan(reader, op, rules);
      for (const write of writes) apply(write);
      return result;
    },
    /** Broken on purpose: the process stops after some of the writes (a store with no transaction). */
    tear(op: TxOp<M>, at: (writes: number) => number) {
      const { writes } = plan(reader, op, rules);
      for (const write of writes.slice(0, at(writes.length))) apply(write);
    },
  };
}
export type Db<M extends { id: number }> = ReturnType<typeof createDb<M>>;
