// The CLI's room replicas on disk (docs/architecture.md, "The room replica"): the file adapter of the shared replica
// storage (shared/replica/storage.ts). The browser keeps the same rooms in IndexedDB (web/features/room-cache/store.ts).
// One JSON file per room in <home>/replica (home = ~/.deco-chat, or DECO_CHAT_HOME: the caller passes the CLI's HOME).
// The folder is 0700 and each file 0600: a replica holds room content. Each write goes to a temporary file first and
// then is renamed over the room's file, so a reader (another CLI on this machine too) never sees half a file.
// The hub keeps its rooms here (cli/hubReplica.ts) with write-through saves (delayMs 0).
import { chmod, mkdir, readdir, readFile, rename, rm, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createSaveBatcher, keepsRow, readRow, replicaRow, type ReplicaRow, type ReplicaStorage } from "../shared/replica/storage";

/** <home>/replica: where the CLI keeps its room replicas. */
export const replicaDir = (home: string) => join(home, "replica");

const SAFE = /^[A-Za-z0-9_-]+$/;
/** The file name for a room id. Room ids are short hex, so they are used as they are; any other id is "~" + its UTF-8
 *  bytes in hex ("~" is not in the safe set, so two ids never get the same name). Never a path: no "/", no "..".
 *  null when the name would be too long for a file system (255 bytes). */
export function replicaFileName(roomId: string): string | null {
  const base = SAFE.test(roomId) ? roomId : `~${[...new TextEncoder().encode(roomId)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
  return roomId && base.length <= 200 ? `${base}.json` : null;
}

export type FileReplicaStore = ReplicaStorage & {
  /** Writes the saves that wait now and resolves when every write so far is on disk (before the CLI exits). */
  flush(): Promise<void>;
};

export function createFileReplicaStore(
  dir: string,
  /** delayMs: how long a save waits for more (default 1 s, docs/replica.md); 0 = write each save at once. */
  options: { now?: () => number; schedule?: (fn: () => void, ms: number) => unknown; delayMs?: number } = {},
): FileReplicaStore {
  const now = options.now ?? Date.now;
  // The timer must not keep the CLI alive: the hub calls flush() before it exits.
  const schedule = options.schedule ?? ((fn: () => void, ms: number) => {
    const timer = setTimeout(fn, ms);
    timer.unref?.();
    return timer;
  });
  // Every disk step runs in order (as IndexedDB transactions do), so a drop after a save is never undone by it.
  let queue: Promise<unknown> = Promise.resolve();
  const run = <T>(fn: () => Promise<T>, fallback: T): Promise<T> => {
    const next = queue.then(fn).catch(() => fallback);
    queue = next;
    return next;
  };
  let ready = false;
  const ensureDir = async () => {
    if (ready) return;
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await chmod(dir, 0o700); // mkdir's mode does not change a folder that is already there
    ready = true;
  };
  const fileOf = (roomId: string) => {
    const name = replicaFileName(roomId);
    return name ? join(dir, name) : null;
  };
  const readFileRow = async (file: string): Promise<ReplicaRow | null> => {
    try {
      return JSON.parse(await readFile(file, "utf8")) as ReplicaRow;
    } catch {
      return null; // missing, or not JSON (a file someone else wrote): not a room
    }
  };
  let tmpCount = 0;
  const writeRow = async (row: ReplicaRow) => {
    const file = fileOf(row.id);
    if (!file) return;
    await ensureDir();
    const tmp = `${file}.${process.pid}.${++tmpCount}.tmp`;
    try {
      await writeFile(tmp, JSON.stringify(row), { mode: 0o600 });
      await rename(tmp, file);
    } catch (e) {
      await rm(tmp, { force: true }).catch(() => {});
      throw e;
    }
  };
  const remove = (file: string | null) => (file ? unlink(file).catch(() => {}) : Promise.resolve());
  const pending = createSaveBatcher((rows) => {
    for (const row of rows) void run(() => writeRow(row), undefined);
  }, schedule, options.delayMs);

  return {
    async load(account, roomId) {
      const file = fileOf(roomId);
      if (!file) return null;
      const row = await run(() => readFileRow(file), null);
      const found = readRow(row, account, now());
      if (found === "expire") void run(() => remove(file), undefined);
      return found === "use" ? row!.room : null;
    },
    save(account, room) {
      const row = replicaRow(account, room, now());
      if (row) pending.add(row);
    },
    drop(roomId) {
      pending.forget(roomId);
      void run(() => remove(fileOf(roomId)), undefined);
    },
    keep(account, roomIds) {
      const wanted = new Set(roomIds);
      void run(async () => {
        for (const name of await readdir(dir).catch(() => [] as string[])) {
          if (!name.endsWith(".json")) continue;
          const row = await readFileRow(join(dir, name));
          if (!row || !keepsRow(row, account, wanted)) await remove(join(dir, name));
        }
      }, undefined);
    },
    clear() {
      pending.clear();
      void run(async () => {
        for (const name of await readdir(dir).catch(() => [] as string[])) await rm(join(dir, name), { force: true, recursive: true });
      }, undefined);
    },
    async flush() {
      pending.flush();
      await run(async () => {}, undefined);
    },
  };
}
