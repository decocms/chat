// The message a thread starts from (deco.chat thread f4c3f59f): while the thread is alive, nobody deletes it (409,
// Gimenes #4621). When its thread is killed ("Deletar thread", shared/threadKill.ts) or deleted, its author deletes it
// like any other message. It runs the room's own code (src/book.ts, changeMessage) over a real SQLite.
//   bun test scripts/delete-thread-origin.test.ts
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";

mock.module("cloudflare:workers", () => ({
  // One module for every file of a `bun test` run: the room tests need its ctx.
  DurableObject: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
  WorkerEntrypoint: class {},
  WorkflowEntrypoint: class {},
  env: {},
}));
const { Book } = await import("../src/book");

const ANA = "ana@example.test";

function room() {
  const db = new Database(":memory:");
  db.run(
    `CREATE TABLE messages (id INTEGER PRIMARY KEY, thread TEXT, author TEXT, kind TEXT, text TEXT, files TEXT, card TEXT,
      choices TEXT, poll TEXT, deleted INTEGER, private_to TEXT, tag TEXT)`,
  );
  db.run(
    `CREATE TABLE epics (id TEXT PRIMARY KEY, title TEXT, from_msg INTEGER, killed INTEGER, killed_by TEXT)`,
  );
  db.run(
    `CREATE TABLE message_edits (msg_id INTEGER, kind TEXT, text TEXT, files TEXT, card TEXT, by TEXT, ts INTEGER)`,
  );
  db.run(`CREATE TABLE files (id TEXT PRIMARY KEY, deleted INTEGER)`);
  db.run(
    `INSERT INTO messages (id, thread, author, text) VALUES (1, 'main', ?, 'origin')`,
    [ANA],
  );
  db.run(`INSERT INTO epics (id, title, from_msg) VALUES ('t1', 'thread', 1)`);
  // The room with its storage only: broadcasts and background work do nothing.
  const book = Object.create(Book.prototype) as InstanceType<typeof Book>;
  const none = (): void => {};
  for (const [name, value] of Object.entries({
    sql: {
      exec(sql: string, ...args: (string | number | null)[]) {
        const rows = db.query(sql).all(...args);
        return {
          toArray: () => rows,
          one: () => rows[0],
          [Symbol.iterator]: () => rows[Symbol.iterator](),
        };
      },
    },
    ctx: { waitUntil: none },
    broadcastAbout: none,
    broadcast: none,
    relast: async (): Promise<void> => {},
    forYouTouch: none,
    filesCount: (): number => 0,
  }))
    Object.defineProperty(book, name, { value });
  const del = (email = ANA) =>
    book.changeMessage(1, { email, agent: false }, null);
  const deleted = () =>
    (
      db.query(`SELECT deleted FROM messages WHERE id = 1`).get() as {
        deleted: number | null;
      }
    ).deleted;
  return { db, del, deleted };
}

test("a live thread keeps its origin: 409", async () => {
  const r = room();
  expect(await r.del()).toMatchObject({ ok: false, status: 409 });
  expect(r.deleted()).toBeNull();
});

test("a killed thread does not block: the origin is deleted, the thread can still come back", async () => {
  const r = room();
  r.db.run(`UPDATE epics SET killed = 1, killed_by = ? WHERE id = 't1'`, [ANA]);
  expect(await r.del()).toEqual({ ok: true });
  expect(r.deleted()).not.toBeNull();
  expect(r.db.query(`SELECT id FROM epics`).all()).toEqual([{ id: "t1" }]);
});

test("a deleted thread does not block", async () => {
  const r = room();
  r.db.run(`DELETE FROM epics WHERE id = 't1'`);
  expect(await r.del()).toEqual({ ok: true });
  expect(r.deleted()).not.toBeNull();
});

test("a killed thread's origin is still only its author's to delete", async () => {
  const r = room();
  r.db.run(`UPDATE epics SET killed = 1 WHERE id = 't1'`);
  expect(await r.del("bia@example.test")).toMatchObject({
    ok: false,
    status: 403,
  });
  expect(r.deleted()).toBeNull();
});
