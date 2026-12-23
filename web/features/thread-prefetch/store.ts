import type { Ack, Message } from "../../../shared/room";
import { REPLICA_MAX_AGE_MS } from "../../../shared/replica/storage";
import { WINDOWS_DB } from "./gate";

/** The newest messages of one thread, kept on the device before you open it (prefetch.ts). It has a database of its
 *  own, opened only for a person with the flag: a new version of `deco-room-cache` would change the saved rooms of
 *  everyone. The rules are the saved rooms' (docs/replica.md): one account, 7 days, best effort, never the truth. */
export type ThreadWindow = {
  /** `${room}/${thread}` */
  key: string;
  account: string;
  room: string;
  thread: string;
  /** In id order, with no gap between the first and the last. */
  messages: Message[];
  acks: Ack[];
  /** The thread's last activity as the list said it when this was read: a newer one reads it again. */
  at: number;
  savedAt: number;
};
const STORE = "windows";
export const windowKey = (room: string, thread: string) => `${room}/${thread}`;

export type WindowStore = {
  load(account: string): Promise<ThreadWindow[]>;
  put(rows: readonly ThreadWindow[], drop: readonly string[]): Promise<void>;
  /** Every row of a room, also the ones that another tab saved. */
  dropRoom(room: string): Promise<void>;
  close(): void;
};
export function createWindowStore(
  idb: IDBFactory | undefined,
  now: () => number = Date.now,
): WindowStore {
  let closed = false;
  const opening = new Promise<IDBDatabase | null>((resolve) => {
    try {
      if (!idb) return resolve(null);
      const request = idb.open(WINDOWS_DB, 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore(STORE, { keyPath: "key" });
      request.onsuccess = () => {
        const db = request.result;
        // Another tab signs out (deleteDatabase): this one lets it.
        db.onversionchange = () => {
          closed = true;
          db.close();
        };
        if (closed) db.close();
        resolve(closed ? null : db);
      };
      request.onerror = request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  const run = async (
    mode: IDBTransactionMode,
    fn: (store: IDBObjectStore) => IDBRequest | void,
  ): Promise<unknown> => {
    const db = await opening;
    if (!db || closed) return undefined;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE, mode);
        const request = fn(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(request?.result);
        tx.onerror = tx.onabort = () => resolve(undefined);
      } catch {
        resolve(undefined);
      }
    });
  };
  return {
    async load(account) {
      const rows = ((await run("readonly", (store) => store.getAll())) ??
        []) as ThreadWindow[];
      const mine = (row: ThreadWindow) =>
        row.account === account && row.savedAt >= now() - REPLICA_MAX_AGE_MS;
      const old = rows.filter((row) => !mine(row));
      if (old.length)
        await this.put(
          [],
          old.map((row) => row.key),
        );
      return rows.filter(mine);
    },
    async put(rows, drop) {
      if (!rows.length && !drop.length) return;
      await run("readwrite", (store) => {
        for (const key of drop) store.delete(key);
        for (const row of rows) store.put(row);
      });
    },
    async dropRoom(room) {
      await run("readwrite", (store) => {
        const all = store.getAll();
        all.onsuccess = () => {
          for (const row of all.result as ThreadWindow[])
            if (row.room === room) store.delete(row.key);
        };
      });
    },
    close() {
      closed = true;
      void opening.then((db) => db?.close());
    },
  };
}
