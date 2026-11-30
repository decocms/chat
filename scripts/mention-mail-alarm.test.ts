// The room's mention mail queue (Book.sendDueMail): an alarm that comes before the queue is due leaves one for it.
// The actual Book over an in-memory SQLite (bun:sqlite) standing in for the Durable Object's storage; D1 is a fake.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
mock.module("cloudflare:workers", () => ({
  DurableObject: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
  WorkerEntrypoint: class {},
  env: {},
}));
const { Book } = await import("../src/book");
const ana = "ana@example.test";
const bruno = "bruno@example.test";

function cursor(rows: Record<string, unknown>[], written: number) {
  return {
    toArray: () => rows,
    one: () => {
      if (!rows[0]) throw Error("no row");
      return rows[0];
    },
    rowsWritten: written,
    [Symbol.iterator]: () => rows[Symbol.iterator](),
  };
}
function fixture() {
  const db = new Database(":memory:");
  const sql = {
    exec(query: string, ...params: (string | number | null)[]) {
      const text = query.trim();
      if (!params.length && /;\s*\S/.test(text)) {
        db.exec(text);
        return cursor([], 0);
      }
      const statement = db.query(text);
      if (statement.columnNames.length)
        return cursor(statement.all(...params) as Record<string, unknown>[], 0);
      return cursor([], statement.run(...params).changes);
    },
  };
  const statement = () => {
    const bound = () => ({
      run: async () => ({ meta: { changes: 0 } }),
      first: async () => null,
      all: async () => ({ results: [] }),
    });
    return { bind: bound, ...bound() };
  };
  const ctx = {
    storage: { sql, getAlarm: async () => null, setAlarm: async () => {} },
    waitUntil: (p: unknown) => void Promise.resolve(p).catch(() => {}),
    getWebSockets: () => [],
    acceptWebSocket: () => {},
    getTags: () => [ana],
    blockConcurrencyWhile: (fn: () => unknown) => fn(),
  };
  const book = new Book(
    ctx as unknown as ConstructorParameters<typeof Book>[0],
    {
      DB: { prepare: statement, batch: async () => [] },
      DOC_ROOMS: {
        idFromName: () => "doc",
        get: () => ({ setText: async () => {} }),
      },
    } as unknown as ConstructorParameters<typeof Book>[1],
  );
  book.set("book_id", "abcdef");
  const wakes: number[] = [];
  book.wakeAt = async (at: number) => {
    wakes.push(at);
  };
  book.members = async () => [ana, bruno];
  return { book, db, wakes };
}

test("an alarm before the mention mail is due wakes the room again at its due time", async () => {
  const { book, db, wakes } = fixture();
  const due = Date.now() + 60_000;
  db.query(`INSERT INTO mail_q (email, msg_id, due) VALUES (?, ?, ?)`).run(
    bruno,
    1,
    due,
  );
  await book.sendDueMail();
  expect(wakes).toEqual([due]);
  // Nothing waiting: no alarm.
  db.query(`DELETE FROM mail_q`).run();
  wakes.length = 0;
  await book.sendDueMail();
  expect(wakes).toEqual([]);
});
