// The account's copy saved on the device (docs/architecture.md, "The account copy on the device"): /api/me as it came
// (the rooms, their rows and counts, the waits) and the threads of the global Inbox's pages (the one thread map's rows,
// and which of them the Inbox listed). A reload draws the lists and the badges from it at once; /api/me and the
// Inbox's first page then replace it. A cache, never the truth: only the server's copies are saved, never an intent.
// One row, in the rooms' database (room-cache/store.ts, store `account`). It is used only by the account that saved it
// (the page's account hint, shared/accountHint.ts) and by the same version of this copy; it goes at sign-out, on
// another account, and after 7 days.
import type { InboxThread, MeResult } from "../../../shared/schemas";
import {
  REPLICA_MAX_AGE_MS,
  REPLICA_SAVE_DELAY_MS,
} from "../../../shared/replica/storage";
import { ACCOUNT_STORE, openCacheDb } from "../room-cache/store";
import { readAccountHint } from "../../../shared/accountHint";

/** The copy's shape. A new shape is a new version: a row of another version is deleted, never read. */
export const ACCOUNT_COPY_VERSION = 1;
/** The threads saved at most (the newest): the Inbox's pages and the thread map. */
export const ACCOUNT_COPY_THREADS = 200;

export type AccountCopy = {
  /** /api/me as the server sent it. */
  me: MeResult;
  /** The global Inbox's threads, in its pages' order (inbox.ts `threads`): its first draw. Null: this account's
   *  Inbox was not read yet, so the Inbox waits for its first page as before. */
  inbox: InboxThread[] | null;
};
export type AccountRow = AccountCopy & {
  id: "account";
  /** The account hint of the page that saved it (shared/accountHint.ts). */
  key: string;
  v: number;
  savedAt: number;
};

/** What a read finds: "use" the copy, or "drop" the row (another account's, another version, too old, or broken). */
export function readAccountRow(
  row: Partial<AccountRow> | null | undefined,
  key: string,
  now: number,
): "use" | "drop" | "none" {
  if (!row) return "none";
  if (
    row.key !== key ||
    row.v !== ACCOUNT_COPY_VERSION ||
    !row.me?.email ||
    !Array.isArray(row.me.books) ||
    !(row.inbox === null || Array.isArray(row.inbox)) ||
    (row.savedAt ?? 0) < now - REPLICA_MAX_AGE_MS
  )
    return "drop";
  return "use";
}

/** The row to save: the newest threads only. */
export function accountRow(
  key: string,
  copy: AccountCopy,
  savedAt: number,
): AccountRow {
  return {
    id: "account",
    key,
    v: ACCOUNT_COPY_VERSION,
    savedAt,
    me: copy.me,
    inbox: copy.inbox?.slice(0, ACCOUNT_COPY_THREADS) ?? null,
  };
}

export type AccountCache = {
  load(key: string): Promise<AccountCopy | null>;
  /** Saves soon (one write per quiet second). */
  save(key: string, copy: AccountCopy): void;
  /** Deletes the copy (sign-out, another account). */
  clear(): void;
};

export function createAccountCache(
  idb: IDBFactory | undefined,
  options: {
    now?: () => number;
    schedule?: (fn: () => void, ms: number) => unknown;
  } = {},
): AccountCache {
  const now = options.now ?? Date.now;
  const schedule = options.schedule ?? setTimeout;
  let opening: Promise<IDBDatabase | null> | null = null;
  const run = (
    mode: IDBTransactionMode,
    fn: (store: IDBObjectStore) => IDBRequest | void,
  ) =>
    (opening ??= openCacheDb(idb)).then(
      (db) =>
        new Promise<unknown>((resolve) => {
          if (!db) return resolve(undefined);
          try {
            const tx = db.transaction(ACCOUNT_STORE, mode);
            const request = fn(tx.objectStore(ACCOUNT_STORE));
            tx.oncomplete = () => resolve(request?.result);
            tx.onerror = tx.onabort = () => resolve(undefined);
          } catch {
            resolve(undefined);
          }
        }),
    );
  let pending: AccountRow | null = null,
    timer: unknown = null;
  return {
    async load(key) {
      const row = (await run("readonly", (store) => store.get("account"))) as
        AccountRow | undefined;
      const found = readAccountRow(row, key, now());
      if (found === "drop") this.clear();
      return found === "use"
        ? { me: row!.me, inbox: row!.inbox ?? null }
        : null;
    },
    save(key, copy) {
      pending = accountRow(key, copy, now());
      timer ??= schedule(() => {
        timer = null;
        const row = pending;
        pending = null;
        if (row) void run("readwrite", (store) => store.put(row));
      }, REPLICA_SAVE_DELAY_MS);
    },
    clear() {
      pending = null;
      void run("readwrite", (store) => store.delete("account"));
    },
  };
}

/** The copy read once as the page starts (main.ts calls it before the app's code loads): the app draws it on its
 *  first frame when it came in time. `value()` is the copy, null (none), or undefined (not read yet). */
export type AccountCopyRead = {
  key: string | null;
  cache: AccountCache;
  ready: Promise<AccountCopy | null>;
  value(): AccountCopy | null | undefined;
};
let started: AccountCopyRead | null = null;
export function readAccountCopy(
  win: Pick<Window, "indexedDB"> & { document: Pick<Document, "cookie"> },
): AccountCopyRead {
  if (started) return started;
  let key: string | null = null;
  try {
    key = readAccountHint(win.document.cookie);
  } catch {
    key = null;
  }
  let idb: IDBFactory | undefined;
  try {
    idb = win.indexedDB ?? undefined;
  } catch {
    idb = undefined;
  }
  const cache = createAccountCache(idb);
  let value: AccountCopy | null | undefined;
  const ready = (key ? cache.load(key) : Promise.resolve(null)).then(
    (copy) => (value = copy),
    () => (value = null),
  );
  started = { key, cache, ready, value: () => value };
  return started;
}
