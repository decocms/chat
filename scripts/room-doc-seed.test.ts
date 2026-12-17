// The room doc's seed: the first message of a person in main writes a short doc (title and what the room is for),
// with no model call. The actual Book over an in-memory SQLite (bun:sqlite); D1 is a fake that knows the title.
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
const { Book, roomDocSeed, isRoomDocSeed } = await import("../src/book");
const email = "owner@example.test";

function fixture(title = "Lançamento do app", bookId = "abcdef123456") {
  const db = new Database(":memory:");
  const cursor = (rows: Record<string, unknown>[]) => ({
    toArray: () => rows,
    one: () => {
      if (!rows[0]) throw Error("no row");
      return rows[0];
    },
    rowsWritten: 0,
    [Symbol.iterator]: () => rows[Symbol.iterator](),
  });
  const sql = {
    exec(query: string, ...params: (string | number | null)[]) {
      const text = query.trim();
      if (!params.length && /;\s*\S/.test(text)) {
        db.exec(text);
        return cursor([]);
      }
      const statement = db.query(text);
      if (statement.columnNames.length)
        return cursor(statement.all(...params) as Record<string, unknown>[]);
      statement.run(...params);
      return cursor([]);
    },
  };
  const pending: Promise<unknown>[] = [];
  const statement = (query: string) => {
    const bound = () => ({
      run: async () => ({ meta: { changes: 0 } }),
      first: async () =>
        /SELECT title FROM books/.test(query) ? { title } : null,
      all: async () => ({ results: [] }),
    });
    return { bind: bound, ...bound() };
  };
  const ctx = {
    storage: { sql, getAlarm: async () => null, setAlarm: async () => {} },
    waitUntil: (p: unknown) =>
      void pending.push(Promise.resolve(p).catch(() => {})),
    getWebSockets: () => [],
    getTags: () => [email],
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
  book.set("book_id", bookId);
  book.wakeAt = async () => {};
  book.routerActions = async () => ({}) as never;
  const write = async (text: string, thread = "main", author = email) => {
    const m = book.addMessage(thread, author, text);
    book.personWrote(thread, text, { id: m.id, author });
    while (pending.length) await pending.shift();
  };
  return { book, write, doc: () => book.get("doc") };
}

test("the seed is the title and what the room is for, under the 120-character 'almost empty' line", () => {
  expect(roomDocSeed("Lançamento do app", "vamos lançar o app no dia 20")).toBe(
    "# Lançamento do app\n\n**Para que serve:** vamos lançar o app no dia 20\n",
  );
  expect(roomDocSeed("Launch", "ship the app", true)).toBe(
    "# Launch\n\n**What it's for:** ship the app\n",
  );
  // The default name is left out: classify renames the room later.
  expect(roomDocSeed("Nova sala", "oi")).toBe("**Para que serve:** oi\n");
  const long = roomDocSeed("T".repeat(120), "palavra ".repeat(40));
  expect(long.trim().length).toBeLessThan(120);
  expect(long.endsWith("…\n")).toBe(true);
  // Inline Markdown and line breaks go: one plain line.
  expect(roomDocSeed("", "**olha**\n\n`isso`")).toBe(
    "**Para que serve:** olha isso\n",
  );
  expect(roomDocSeed("Sala", "   ")).toBe("");
});

test("an empty doc or a seed asks for a draft; a written doc does not", () => {
  expect(isRoomDocSeed("")).toBe(true);
  expect(isRoomDocSeed("# Sala\n")).toBe(true);
  expect(isRoomDocSeed(roomDocSeed("Sala", "um objetivo"))).toBe(true);
  expect(isRoomDocSeed(roomDocSeed("Room", "a goal", true))).toBe(true);
  expect(
    isRoomDocSeed(`${roomDocSeed("Sala", "um objetivo")}\n## Escopo\n- x\n`),
  ).toBe(false);
});

test("the first message of a person in main seeds an empty room doc", async () => {
  const f = fixture();
  await f.write("quero organizar o lançamento do app");
  expect(f.doc()).toBe(
    "# Lançamento do app\n\n**Para que serve:** quero organizar o lançamento do app\n",
  );
  // Only the first message: the seed stays as it was.
  await f.write("outra coisa");
  expect(f.doc()).toContain("quero organizar");
});

test("the seed never writes over a doc, and needs the first message of a person in main", async () => {
  const written = fixture();
  written.book.setDoc("# Escopo\n\nJá escrito.\n", email);
  await written.write("oi");
  expect(written.doc()).toBe("# Escopo\n\nJá escrito.\n");

  // A room with an earlier message of a person and still no doc is not seeded from a later one.
  const old = fixture();
  old.book.addMessage("main", email, "mensagem antiga");
  await old.write("nova mensagem");
  expect(old.doc()).toBeNull();

  // An agent's message is not a person's: the next person's message is still the first one.
  const agent = fixture();
  agent.book.addMessage("main", email, "linha do agente", { kind: "agent" });
  await agent.write("o primeiro pedido");
  expect(agent.doc()).toContain("o primeiro pedido");
});
