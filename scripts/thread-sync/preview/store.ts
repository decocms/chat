// The saved copies in IndexedDB. One database for each mode and replica (upstream, account and chosen
// threads: adapter/labels.ts): thread-sync-<mode>-<replica>. The locks and the notes between tabs have the same name.
import { noAccess, plan, type SavedReader } from "../core/saved";
import type {
  Access,
  Config,
  Key,
  ListRow,
  SavedWindow,
  TxOp,
  TxResult,
} from "../core/types";

export const PREFIX = "thread-sync-";
export const dbName = (mode: string, replica: string) =>
  `${PREFIX}${mode}-${replica}`;

const result = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
export function openDb(name: string, stores: readonly string[]) {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      for (const store of stores) request.result.createObjectStore(store);
    };
    request.onsuccess = () => {
      // Another tab deletes the data: do not hold it back.
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  });
}
export function deleteDb(name: string) {
  return new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Another tab has it open."));
  });
}
/** Every database of the preview, of each account and selection, the ones of earlier runs too. */
export async function wipeAll() {
  const names = (await indexedDB.databases())
    .map((d) => d.name ?? "")
    .filter((name) => name.startsWith(PREFIX));
  for (const name of names) await deleteDb(name);
  return names.length;
}

type Size = { version: number; bytes: number };
/** The core's store. `plan` decides inside the transaction, so the access is checked with the write: all of it is
 *  written, or nothing. null: it was aborted. */
export async function openSaved<M extends { id: number }>(
  name: string,
  rules: Pick<Config<M>, "size" | "snippet" | "keep">,
) {
  const db = await openDb(name, ["access", "rows", "windows", "sizes"]);
  async function run(op: TxOp<M>): Promise<TxResult<M> | null> {
    try {
      const reads = op.op === "read" || op.op === "load";
      const tx = db.transaction(
        ["access", "rows", "windows", "sizes"],
        reads ? "readonly" : "readwrite",
      );
      const done = new Promise<boolean>((resolve) => {
        tx.oncomplete = () => resolve(true);
        tx.onabort = () => resolve(false);
      });
      const store = (which: string) => tx.objectStore(which);
      const one = "key" in op ? op.key : null;
      // All asked at once: a transaction ends when nothing is asked of it.
      const [access, rows, keys, sizes, window] = await Promise.all([
        result<Access | undefined>(store("access").get("access")),
        one === null
          ? result<ListRow[]>(store("rows").getAll())
          : result<ListRow | undefined>(store("rows").get(one)).then((r) =>
              r ? [r] : [],
            ),
        result(store("sizes").getAllKeys()),
        result<Size[]>(store("sizes").getAll()),
        one === null
          ? undefined
          : result<SavedWindow<M> | undefined>(store("windows").get(one)),
      ]);
      const byKey = new Map(rows.map((r) => [r.key, r]));
      // The messages come only for the thread of the operation. Of the others, `plan` needs the version and the size.
      const windows = new Map<Key, SavedWindow<M>>(
        keys.map((key, i) => [
          String(key),
          { ...sizes[i]!, messages: [], more: false },
        ]),
      );
      if (one !== null && window) windows.set(one, window);
      const reader: SavedReader<M> = {
        access: () => access ?? noAccess(),
        row: (key) => byKey.get(key),
        window: (key) => windows.get(key),
        rows: () => byKey.values(),
        windows: () => windows.entries(),
      };
      const { writes, result: answer } = plan(reader, op, rules);
      for (const write of writes)
        if (write.t === "access") store("access").put(write.access, "access");
        else if (write.t === "clear")
          for (const which of ["rows", "windows", "sizes"])
            store(which).clear();
        else if (write.t === "row") {
          if (write.row) store("rows").put(write.row, write.key);
          else store("rows").delete(write.key);
        } else if (write.window) {
          store("windows").put(write.window, write.key);
          const { version, bytes } = write.window;
          store("sizes").put({ version, bytes } satisfies Size, write.key);
        } else {
          store("windows").delete(write.key);
          store("sizes").delete(write.key);
        }
      return (await done) ? answer : null;
    } catch {
      return null;
    }
  }
  return { run, close: () => db.close() };
}
