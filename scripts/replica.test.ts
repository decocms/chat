// The room replica (shared/replica): one contract for both storage adapters (IndexedDB in the browser over a small
// in-memory IndexedDB, files in the CLI over a temporary folder), the CLI's file rules (0700/0600, atomic writes, safe
// names), and the shared module stays isomorphic (no Svelte, no DOM, no node:).
import { afterAll, describe, expect, test } from "bun:test";
import {
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Room } from "../shared/room";
import { reduceRoom } from "../shared/replica/reduce";
import {
  REPLICA_MAX_AGE_MS,
  REPLICA_MAX_MESSAGES,
  type ReplicaStorage,
} from "../shared/replica/storage";
import { batchEvents } from "../shared/replica/sync";
import { createRoomCache } from "../web/features/room-cache/store";
import {
  createFileReplicaStore,
  replicaDir,
  replicaFileName,
} from "../cli/replicaStore";
import { fakeIndexedDb } from "./fake-indexeddb";

const room = (
  id: string,
  me = "a@test",
  changes: Partial<Room> = {},
): Room => ({
  id,
  me,
  book: { title: id, owner: me },
  members: [me],
  messages: [{ id: 5, author: me, text: "hi", ts: 1, thread: "main" }],
  epics: [],
  typing: { "5": "smart" },
  online: [],
  suggestions: [],
  at: 100,
  eh: "h1",
  ...changes,
});
const tick = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};

const temps: string[] = [];
afterAll(async () => {
  for (const dir of temps) await rm(dir, { recursive: true, force: true });
});
const tempHome = async () => {
  const dir = await mkdtemp(join(tmpdir(), "deco-chat-replica-"));
  temps.push(dir);
  return dir;
};

type Harness = {
  store: ReplicaStorage;
  clock: { now: number };
  /** Run the batched save timers and wait until the storage has every write. */
  settle(): Promise<void>;
  /** The room ids on the storage now. */
  ids(): Promise<string[]>;
};

const adapters: Record<string, () => Promise<Harness>> = {
  async indexeddb() {
    const { idb, rows } = fakeIndexedDb();
    const clock = { now: 1_000_000_000 };
    const timers: (() => void)[] = [];
    const store = createRoomCache(idb, {
      now: () => clock.now,
      schedule: (fn) => timers.push(fn),
    });
    return {
      store,
      clock,
      async settle() {
        while (timers.length) timers.shift()!();
        await tick();
      },
      ids: async () => [...rows.keys()].sort(),
    };
  },
  async files() {
    const dir = replicaDir(await tempHome());
    const clock = { now: 1_000_000_000 };
    const timers: (() => void)[] = [];
    const store = createFileReplicaStore(dir, {
      now: () => clock.now,
      schedule: (fn) => timers.push(fn),
    });
    return {
      store,
      clock,
      async settle() {
        while (timers.length) timers.shift()!();
        await store.flush();
      },
      ids: async () =>
        (await readdir(dir).catch(() => [] as string[]))
          .filter((name) => name.endsWith(".json"))
          .map((name) => name.slice(0, -5))
          .sort(),
    };
  },
};

for (const [name, make] of Object.entries(adapters))
  describe(`replica storage contract: ${name}`, () => {
    test("saves in batches, the newest room wins, and reads back without typing and history", async () => {
      const h = await make();
      h.store.save("a@test", room("r1"));
      h.store.save(
        "a@test",
        room("r1", "a@test", { at: 200, history: { 5: [] } }),
      );
      h.store.save("a@test", room("r2"));
      expect(await h.ids()).toEqual([]);
      await h.settle();
      expect(await h.ids()).toEqual(["r1", "r2"]);
      const saved = await h.store.load("a@test", "r1");
      expect(saved?.at).toBe(200);
      expect(saved?.typing).toEqual({});
      expect(saved?.history).toBeUndefined();
      expect(await h.store.load("a@test", "none")).toBeNull();
    });

    test("only the account that saved a room reads it, and another account's room is never saved", async () => {
      const h = await make();
      h.store.save("a@test", room("r1"));
      h.store.save("a@test", room("r2", "b@test"));
      await h.settle();
      expect(await h.ids()).toEqual(["r1"]);
      expect(await h.store.load("b@test", "r1")).toBeNull();
      // Another account's read does not delete it.
      expect(await h.store.load("a@test", "r1")).not.toBeNull();
    });

    test("a room saved more than 7 days ago is not used and is deleted", async () => {
      const h = await make();
      h.store.save("a@test", room("r1"));
      await h.settle();
      h.clock.now += REPLICA_MAX_AGE_MS - 1;
      expect(await h.store.load("a@test", "r1")).not.toBeNull();
      h.clock.now += 2;
      expect(await h.store.load("a@test", "r1")).toBeNull();
      await h.settle();
      expect(await h.ids()).toEqual([]);
    });

    test("keeps the newest 400 messages", async () => {
      const h = await make();
      h.store.save(
        "a@test",
        room("r1", "a@test", {
          messages: Array.from({ length: 450 }, (_, i) => ({
            id: i + 1,
            author: "a@test",
            text: `m${i}`,
            ts: i,
            thread: "main",
          })),
        }),
      );
      await h.settle();
      const saved = await h.store.load("a@test", "r1");
      expect(saved?.messages).toHaveLength(REPLICA_MAX_MESSAGES);
      expect(saved?.messages[0]?.id).toBe(51);
    });

    test("drop removes a room and a save still waiting for it; keep prunes; clear deletes all", async () => {
      const h = await make();
      for (const id of ["r1", "r2", "r3"]) h.store.save("a@test", room(id));
      await h.settle();
      h.store.save("a@test", room("r1", "a@test", { at: 300 }));
      h.store.drop("r1");
      await h.settle();
      expect(await h.ids()).toEqual(["r2", "r3"]);
      h.store.save("b@test", room("r9", "b@test"));
      await h.settle();
      h.store.keep("a@test", ["r2", "r9"]);
      await h.settle();
      // r9 is another account's room: keep(a) drops it, as it drops r3 (no longer one of a's rooms).
      expect(await h.ids()).toEqual(["r2"]);
      h.store.save("a@test", room("r4"));
      h.store.clear();
      await h.settle();
      expect(await h.ids()).toEqual([]);
    });
  });

test("files: the folder is 0700, each room file 0600, and no temporary file stays", async () => {
  const home = await tempHome();
  const dir = replicaDir(home);
  expect(dir).toBe(join(home, "replica"));
  const store = createFileReplicaStore(dir, { schedule: (fn) => fn() });
  store.save("a@test", room("abc123"));
  await store.flush();
  if (process.platform !== "win32") {
    expect((await stat(dir)).mode & 0o777).toBe(0o700);
    expect((await stat(join(dir, "abc123.json"))).mode & 0o777).toBe(0o600);
  }
  expect(await readdir(dir)).toEqual(["abc123.json"]);
  const row = JSON.parse(await readFile(join(dir, "abc123.json"), "utf8"));
  expect(row).toMatchObject({ id: "abc123", account: "a@test" });
});

test("files: write-through (delayMs 0, the CLI hub) writes each save at once, with no timer", async () => {
  const dir = replicaDir(await tempHome());
  let timers = 0;
  const store = createFileReplicaStore(dir, {
    delayMs: 0,
    schedule: (fn) => {
      timers++;
      return fn();
    },
  });
  store.save("a@test", room("abc123"));
  store.save("a@test", room("abc123", "a@test", { eh: "h2" }));
  await store.flush();
  expect(timers).toBe(0);
  const row = JSON.parse(await readFile(join(dir, "abc123.json"), "utf8"));
  expect(row.room.eh).toBe("h2");
});

test("files: a room id never becomes a path, and two ids never share a file", () => {
  expect(replicaFileName("f94aedb83899")).toBe("f94aedb83899.json");
  for (const id of ["../x", "a/b", "..", ".", "a\\b", "a b", "ção"]) {
    const name = replicaFileName(id)!;
    expect(name).toMatch(/^~[0-9a-f]+\.json$/);
  }
  expect(replicaFileName("~61")).not.toBe(replicaFileName("a"));
  expect(replicaFileName("")).toBeNull();
  expect(replicaFileName("x".repeat(500))).toBeNull();
});

test("files: a broken or foreign file reads as no room and keep removes it", async () => {
  const dir = replicaDir(await tempHome());
  const store = createFileReplicaStore(dir, { schedule: (fn) => fn() });
  store.save("a@test", room("r1"));
  await store.flush();
  await writeFile(join(dir, "r2.json"), "{not json");
  expect(await store.load("a@test", "r2")).toBeNull();
  store.keep("a@test", ["r1", "r2"]);
  await store.flush();
  expect(await readdir(dir)).toEqual(["r1.json"]);
  // A folder that is not there yet reads as empty.
  const empty = createFileReplicaStore(join(dir, "missing"));
  expect(await empty.load("a@test", "r1")).toBeNull();
});

test("the shared reducer replays a messages.getMany read into a saved room (the CLI and browser use the same rules)", () => {
  const saved = room("r1");
  const next = batchEvents({
    messages: [
      { id: 5, author: "a@test", text: "edited", ts: 1, thread: "main" },
      { id: 6, author: "b@test", text: "new", ts: 2, thread: "e1" },
    ],
    acks: [],
    missing: [],
  }).reduce<Room | null>((r, event) => reduceRoom(r, event, "r1"), saved);
  expect(next?.messages.map((m) => m.text)).toEqual(["edited", "new"]);
  expect(next?.unread).toEqual(["e1"]);
});

test("shared/replica stays isomorphic: no Svelte, no DOM globals, no node: imports", async () => {
  const dir = join(import.meta.dir, "../shared/replica");
  for (const name of await readdir(dir)) {
    const source = await readFile(join(dir, name), "utf8");
    expect(source).not.toMatch(/from\s+["'](node:|svelte|bun)/);
    expect(source).not.toMatch(/\b(window|document|indexedDB|localStorage)\./);
  }
});

test("a moved message moves in the origins too: the origin card names its thread now", () => {
  const origin = { id: 2, author: "a@test", text: "x", ts: 1, thread: "main" };
  const next = reduceRoom(
    room("r", "a@test", { origins: [origin] }),
    { t: "moved", id: 2, thread: "aaaa1111" },
    "r",
  );
  expect(next?.origins?.[0]?.thread).toBe("aaaa1111");
});
