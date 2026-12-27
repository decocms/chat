/**
 * The sound of the voice messages that did not reach the room yet, by the send's client_id: in memory, and on this
 * device so a reload or a closed app does not lose it (composer/outbox.ts keeps the rest of the message). It goes when
 * the room has the message, when you discard it, and at sign-out.
 */
export type VoiceStore = {
  /** The sound, if this tab has it in memory: a play in a tap cannot wait. */
  now(id: string): Blob | undefined;
  read(id: string): Promise<Blob | undefined>;
  write(id: string, sound: Blob): void;
  remove(id: string): void;
  clear(): void;
};
const DB = "vb-voice",
  STORE = "unsent",
  KEEP_MS = 30 * 24 * 60 * 60_000;
type Row = { bytes: ArrayBuffer; type: string; at: number };

export function memoryVoices(): VoiceStore {
  const sounds = new Map<string, Blob>();
  return {
    now: (id) => sounds.get(id),
    read: async (id) => sounds.get(id),
    write: (id, sound) => void sounds.set(id, sound),
    remove: (id) => void sounds.delete(id),
    clear: () => sounds.clear(),
  };
}

/** Every access is guarded: a browser without the database only loses what a reload would bring back. */
export function deviceVoices(idb: IDBFactory | undefined): VoiceStore {
  const memory = memoryVoices();
  let opening: Promise<IDBDatabase | null> | undefined;
  const open = () =>
    (opening ??= new Promise((resolve) => {
      if (!idb) return resolve(null);
      try {
        const request = idb.open(DB, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE);
        request.onsuccess = () => resolve(request.result);
        request.onerror = request.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    }));
  async function run<T>(
    mode: IDBTransactionMode,
    act: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T | undefined> {
    const db = await open();
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const request = act(db.transaction(STORE, mode).objectStore(STORE));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(undefined);
      } catch {
        resolve(undefined);
      }
    });
  }
  /** A sound whose message was dropped from a full outbox has nobody to remove it. */
  const prune = () =>
    run("readwrite", (store) => {
      const request = store.openCursor();
      request.addEventListener("success", () => {
        const cursor = request.result;
        if (!cursor) return;
        const row = cursor.value as Partial<Row>;
        if ((row.at ?? 0) < Date.now() - KEEP_MS) cursor.delete();
        cursor.continue();
      });
      return request;
    });
  return {
    now: memory.now,
    async read(id) {
      const here = memory.now(id);
      if (here) return here;
      const row = await run<Partial<Row> | undefined>("readonly", (store) =>
        store.get(id),
      );
      if (!row?.bytes) return;
      const sound = new Blob([row.bytes], { type: row.type });
      memory.write(id, sound);
      return sound;
    },
    write(id, sound) {
      memory.write(id, sound);
      void (async () => {
        const row: Row = {
          bytes: await sound.arrayBuffer(),
          type: sound.type,
          at: Date.now(),
        };
        // It may have reached the room meanwhile.
        if (!memory.now(id)) return;
        await run("readwrite", (store) => store.put(row, id));
        if (!memory.now(id))
          await run("readwrite", (store) => store.delete(id));
        void prune();
      })();
    },
    remove(id) {
      memory.remove(id);
      void run("readwrite", (store) => store.delete(id));
    },
    clear() {
      memory.clear();
      void run("readwrite", (store) => store.clear());
    },
  };
}
let shared: VoiceStore | undefined;
/** The app's one store: the composers write to it and the chat plays from it. */
export function browserVoices(): VoiceStore {
  if (shared) return shared;
  let idb: IDBFactory | undefined;
  try {
    idb = globalThis.indexedDB;
  } catch {
    idb = undefined;
  }
  return (shared = deviceVoices(idb));
}
