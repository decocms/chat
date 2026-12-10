import {
  createSaveBatcher,
  keepsRow,
  readRow,
  replicaRow,
  type ReplicaRow,
  type ReplicaStorage,
} from "../../../shared/replica/storage";
export { savedRoom } from "../../../shared/replica/storage";

/** Rooms kept in IndexedDB (cache plan PR 3, Gimenes #4553): a room opened after a reload draws at once from here,
 *  and its socket resumes from it (since/at/eh, PR 2). It is a cache, never the truth: the server's answer replaces
 *  it. Only the signed-in person's rooms are kept, DMs too (a DM is a room like any other). A sign-out, another
 *  account or a room you left deletes them. The browser adapter of the shared replica storage
 *  (shared/replica/storage.ts): the CLI keeps the same rooms in files (cli/replicaStore.ts). */
export type RoomCache = ReplicaStorage;

const DB = "deco-room-cache",
  STORE = "rooms";

export function createRoomCache(
  idb: IDBFactory | undefined,
  options: {
    now?: () => number;
    schedule?: (fn: () => void, ms: number) => unknown;
    /** After a keep: the rooms wanted and the ones saved (keys only), for browser RUM's coverage. */
    onKept?: (wanted: readonly string[], saved: ReadonlySet<string>) => void;
  } = {},
): RoomCache {
  const now = options.now ?? Date.now;
  const schedule = options.schedule ?? setTimeout;
  let opening: Promise<IDBDatabase | null> | null = null;
  const open = () =>
    (opening ??= new Promise<IDBDatabase | null>((resolve) => {
      try {
        if (!idb) return resolve(null);
        const request = idb.open(DB, 1);
        request.onupgradeneeded = () =>
          request.result.createObjectStore(STORE, { keyPath: "id" });
        request.onsuccess = () => resolve(request.result);
        request.onerror = request.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    }));
  const run = (
    mode: IDBTransactionMode,
    fn: (store: IDBObjectStore) => IDBRequest | void,
  ) =>
    open().then(
      (db) =>
        new Promise<unknown>((resolve) => {
          if (!db) return resolve(undefined);
          try {
            const tx = db.transaction(STORE, mode);
            const request = fn(tx.objectStore(STORE));
            tx.oncomplete = () => resolve(request?.result);
            tx.onerror = tx.onabort = () => resolve(undefined);
          } catch {
            resolve(undefined);
          }
        }),
    );
  // Batched saves: the newest room for each id waits one quiet second, so a burst of events is one write.
  const pending = createSaveBatcher((rows) => {
    void run("readwrite", (store) => {
      for (const row of rows) store.put(row);
    });
  }, schedule);
  return {
    async load(account, roomId) {
      const row = (await run("readonly", (store) => store.get(roomId))) as
        ReplicaRow | undefined;
      const found = readRow(row, account, now());
      if (found === "expire") this.drop(roomId);
      return found === "use" ? row!.room : null;
    },
    save(account, room) {
      const row = replicaRow(account, room, now());
      if (row) pending.add(row);
    },
    drop(roomId) {
      pending.forget(roomId);
      void run("readwrite", (store) => store.delete(roomId));
    },
    keep(account, roomIds) {
      const wanted = new Set(roomIds),
        saved = new Set<string>();
      void run("readwrite", (store) => {
        const cursor = store.openCursor();
        cursor.onsuccess = () => {
          const at = cursor.result;
          if (!at) return options.onKept?.(roomIds, saved);
          if (!keepsRow(at.value as ReplicaRow, account, wanted)) at.delete();
          else saved.add((at.value as ReplicaRow).id);
          at.continue();
        };
        return cursor;
      });
    },
    clear() {
      pending.clear();
      void run("readwrite", (store) => store.clear());
    },
  };
}
