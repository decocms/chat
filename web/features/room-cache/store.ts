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
  STORE = "rooms",
  /** Version 2 adds the account's copy (web/features/state/accountCache.ts). Version 3 empties the saved rooms once:
   *  a room saved before #1693 can hold one old message alone, and the app does not read the messages after it.
   *  Never a lower number: a browser refuses to open a database with an older version than the one that it has. */
  VERSION = 3;
export const ACCOUNT_STORE = "account";

/** The database of the saved rooms and the account's copy. The caller keeps the function that this returns: it opens
 *  the database once, at its first call. Null without IndexedDB, or while another tab keeps an older version open
 *  (memory only). When that tab lets go, the next call gets the database. It closes itself for a newer version. */
export function cacheDb(
  idb: IDBFactory | undefined,
): () => Promise<IDBDatabase | null> {
  let opening: Promise<IDBDatabase | null> | null = null;
  return () =>
    (opening ??= new Promise<IDBDatabase | null>((resolve) => {
      try {
        if (!idb) return resolve(null);
        const request = idb.open(DB, VERSION);
        request.onupgradeneeded = (event) => {
          const db = request.result;
          if (!db.objectStoreNames.contains(STORE))
            db.createObjectStore(STORE, { keyPath: "id" });
          else if (event.oldVersion < 3)
            request.transaction!.objectStore(STORE).clear();
          if (!db.objectStoreNames.contains(ACCOUNT_STORE))
            db.createObjectStore(ACCOUNT_STORE, { keyPath: "id" });
        };
        request.onsuccess = () => {
          const db = request.result;
          db.onversionchange = () => db.close();
          // After `blocked` the first answer was null: the next calls get this one.
          opening = Promise.resolve(db);
          resolve(db);
        };
        request.onerror = request.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    }));
}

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
  const open = cacheDb(idb);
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
  // `unwritten`: those rooms, for a read in that second. The stored row lacks what came in it.
  const unwritten = new Map<string, ReplicaRow>();
  const pending = createSaveBatcher((rows) => {
    unwritten.clear();
    void run("readwrite", (store) => {
      for (const row of rows) store.put(row);
    });
  }, schedule);
  return {
    async load(account, roomId) {
      const row =
        unwritten.get(roomId) ??
        ((await run("readonly", (store) => store.get(roomId))) as
          ReplicaRow | undefined);
      const found = readRow(row, account, now());
      if (found === "expire") this.drop(roomId);
      return found === "use" ? row!.room : null;
    },
    save(account, room) {
      const row = replicaRow(account, room, now());
      if (!row) return;
      unwritten.set(row.id, row);
      pending.add(row);
    },
    drop(roomId) {
      unwritten.delete(roomId);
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
      unwritten.clear();
      pending.clear();
      void run("readwrite", (store) => store.clear());
    },
  };
}
