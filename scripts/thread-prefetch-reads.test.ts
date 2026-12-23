// A thread saved ahead is not a thread read: the calls of the thread prefetch write nothing in the room (no read
// point, no "Lido", no presence). It runs the room's own code (src/book.ts) over a real SQLite.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { readFileSync } from "node:fs";
import { type ContentPorts, handleContentRpc } from "../src/contentRpc";

mock.module("cloudflare:workers", () => ({
  DurableObject: class {},
  WorkerEntrypoint: class {},
  WorkflowEntrypoint: class {},
  env: {},
}));
const { Book } = await import("../src/book");

const ANA = "ana@example.com",
  ROOM = "aaaaaaaaaaaa";

test("messages.list and messages.getMany write nothing and touch no other port", async () => {
  const db = new Database(":memory:");
  db.run(`CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT)`);
  db.run(
    `CREATE TABLE messages (id INTEGER PRIMARY KEY, thread TEXT, author TEXT, text TEXT, ts INTEGER, private_to TEXT, reply_to INTEGER)`,
  );
  db.run(
    `CREATE TABLE acks (msg_id INTEGER, agent TEXT, email TEXT, who TEXT, status TEXT, ts INTEGER, note TEXT, name TEXT, kind TEXT, agent_id TEXT)`,
  );
  db.run(`INSERT INTO meta VALUES ('book_id', ?)`, [ROOM]);
  for (let id = 1; id <= 80; id++)
    db.run(
      `INSERT INTO messages (id, thread, author, text, ts) VALUES (?, 't1', 'bia@example.com', ?, ?)`,
      [id, `m${id}`, id],
    );
  // From here on SQLite itself refuses a write, and thread_reads and receipts do not exist.
  db.run(`PRAGMA query_only = ON`);
  const statements: string[] = [];
  const touched: string[] = [];
  // The room with its storage only: a broadcast, a socket or D1 throws.
  const book = Object.create(Book.prototype) as InstanceType<typeof Book>;
  Object.defineProperty(book, "sql", {
    value: {
      exec(sql: string, ...args: (string | number)[]) {
        statements.push(sql.trim());
        const rows = db.query(sql).all(...args);
        return {
          toArray: () => rows,
          one: () => rows[0],
          [Symbol.iterator]: () => rows[Symbol.iterator](),
        };
      },
    },
  });
  const allowed: Partial<ContentPorts> = {
    isMember: async () => true,
    page: async (room, q) => book.roomMessages(room, q, ANA),
    byIds: async (room, ids) => book.messagesByIds(room, ids, ANA),
  };
  const ports = new Proxy(allowed, {
    get(target, name) {
      if (name in target) return target[name as keyof ContentPorts];
      touched.push(String(name));
      return undefined;
    },
    ownKeys: (target) => Reflect.ownKeys(target),
  }) as ContentPorts;
  const errors: unknown[] = [];
  const call = async (method: string, params: object) =>
    JSON.parse(
      (await handleContentRpc(
        JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        ports,
        (error) => void errors.push(error),
      ))!,
    ) as { result: { items: { id: number }[] } };
  const page = await call("messages.list", {
    room: ROOM,
    thread: "t1",
    limit: 60,
  });
  const some = await call("messages.getMany", { room: ROOM, ids: [3, 80] });
  expect(errors).toEqual([]);
  expect(page.result.items.map((m) => m.id)).toEqual(
    Array.from({ length: 60 }, (_, i) => i + 21),
  );
  expect(some.result.items.map((m) => m.id)).toEqual([3, 80]);
  expect(touched).toEqual([]);
  expect(statements.length).toBeGreaterThan(0);
  expect(statements.filter((sql) => !/^SELECT\b/i.test(sql))).toEqual([]);
});

test("the prefetch calls no other method: room.get can write a first read point, room.here is presence", () => {
  const code = [
    "prefetch.ts",
    "window.ts",
    "store.ts",
    "candidates.ts",
    "gate.ts",
  ]
    .map((name) =>
      readFileSync(
        new URL(`../web/features/thread-prefetch/${name}`, import.meta.url),
        "utf8",
      ),
    )
    .join("\n");
  const methods = new Set(
    [
      ...code.matchAll(
        /["'`]((?:messages|room|events|call|thread)\.[a-zA-Z]+)["'`]/g,
      ),
    ].map((m) => m[1]),
  );
  // messages.getMany goes through the data flow's readByIds (checked in thread-prefetch.test.ts).
  expect([...methods]).toEqual(["messages.list"]);
});
