// A board change (Book.epicsChanged) tells the apps to read /api/me again only when D1 changed for them, and a burst
// of changes goes out once, with the newest board. The actual Book over in-memory SQLite; D1 is a second bun:sqlite
// database with the real books, waits and members rows, so its change counts are real.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import type { PersonEvent } from "../shared/person";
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
const { Book, coalesce } = await import("../src/book");
const voce = "voce@example.com",
  ana = "ana@example.com",
  bia = "bia@example.com";

function fixture(opts: { counts?: boolean } = {}) {
  const room = new Database(":memory:"),
    db = new Database(":memory:");
  db.exec(`CREATE TABLE waits (book_id TEXT, ref TEXT, email TEXT, thread TEXT, topic TEXT, author TEXT, text TEXT, ts INTEGER, about TEXT, PRIMARY KEY (book_id, ref, email));
    CREATE TABLE books (id TEXT PRIMARY KEY, epics TEXT, title TEXT, owner TEXT);
    CREATE TABLE members (book_id TEXT, email TEXT);
    CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, handle TEXT);
    CREATE TABLE events (name TEXT, path TEXT, visitor TEXT, country TEXT, user TEXT, dims TEXT, ts INTEGER);
    INSERT INTO books (id, title) VALUES ('room01', 'Produto');
    INSERT INTO members VALUES ('room01', '${voce}'), ('room01', '${ana}'), ('room01', '${bia}');`);
  const batches: number[] = [];
  const prepare = (query: string) => {
    const bound = (...params: (string | number | null)[]) => ({
      run: async () => ({
        meta: { changes: db.query(query).run(...params).changes },
      }),
      first: async () => db.query(query).get(...params) ?? null,
      all: async () => ({ results: db.query(query).all(...params) }),
    });
    return { bind: bound, ...bound() };
  };
  const D1 = {
    prepare,
    batch: async (statements: { run: () => Promise<unknown> }[]) => {
      batches.push(statements.length);
      const out = [];
      for (const s of statements) out.push(await s.run());
      // An answer without change counts (counts: false): the Book must take it as a change.
      return opts.counts === false ? out.map(() => ({ meta: {} })) : out;
    },
  };
  const sql = {
    exec(query: string, ...params: (string | number | null)[]) {
      const text = query.trim();
      if (!params.length && /;\s*\S/.test(text)) {
        room.exec(text);
        return {
          toArray: () => [],
          one: () => ({}),
          rowsWritten: 0,
          [Symbol.iterator]: () => [][Symbol.iterator](),
        };
      }
      const statement = room.query(text);
      let written = 0;
      const rows = statement.columnNames.length
        ? (statement.all(...params) as Record<string, unknown>[])
        : ((written = statement.run(...params).changes), []);
      return {
        toArray: () => rows,
        one: () => rows[0],
        rowsWritten: written,
        [Symbol.iterator]: () => rows[Symbol.iterator](),
      };
    },
  };
  const pending: Promise<unknown>[] = [];
  const ctx = {
    storage: { sql, getAlarm: async () => null, setAlarm: async () => {} },
    waitUntil: (p: unknown) =>
      void pending.push(Promise.resolve(p).catch(() => {})),
    getWebSockets: () => [],
    getTags: () => [],
    blockConcurrencyWhile: (fn: () => unknown) => fn(),
  };
  // Every Person call: who, and the events (a poke is one event, the outbox an array).
  const calls: { who: string; events: PersonEvent[] }[] = [];
  const book = new Book(
    ctx as unknown as ConstructorParameters<typeof Book>[0],
    {
      DB: D1,
      PEOPLE: {
        idFromName: (email: string) => email,
        get: (who: string) => ({
          fetch: async (_url: string, init: { body: string }) => {
            const body = JSON.parse(init.body) as PersonEvent | PersonEvent[];
            calls.push({ who, events: Array.isArray(body) ? body : [body] });
            return new Response(null, { status: 204 });
          },
        }),
      },
      DOC_ROOMS: {
        idFromName: () => "doc",
        get: () => ({ setText: async () => {}, kickAll: async () => {} }),
      },
    } as unknown as ConstructorParameters<typeof Book>[1],
  );
  book.set("book_id", "room01");
  book.wakeAt = async () => {};
  // The board pushes that went out (to the sockets and the data flow).
  const pushes: {
    t: string;
    changed?: { id: string; status: string; tasks: unknown[] }[];
  }[] = [];
  const broadcast = book.broadcast.bind(book);
  book.broadcast = (data, except) => {
    if (data.t === "epics" || data.t === "epicsPatch")
      pushes.push(data as (typeof pushes)[number]);
    broadcast(data, except);
  };
  /** Let every waitUntil (the deferred board push, the D1 writes, the pokes) finish. */
  const settle = async () => {
    while (pending.length) await Promise.all(pending.splice(0));
  };
  /** Who got a {t:"me"} poke since the last call, sorted. */
  const poked = () => {
    const who = calls
      .filter((c) => c.events.some((e) => e.t === "me"))
      .map((c) => c.who)
      .sort();
    calls.length = 0;
    return who;
  };
  const tasks = (epic: string) =>
    (
      room
        .query(`SELECT id FROM tasks WHERE epic_id = ? ORDER BY ts`)
        .all(epic) as { id: string }[]
    ).map((r) => r.id);
  const status = (epic: string) =>
    (
      room.query(`SELECT status FROM epics WHERE id = ?`).get(epic) as {
        status: string;
      }
    ).status;
  const summary = () =>
    JSON.parse(
      (
        db.query(`SELECT epics FROM books WHERE id = 'room01'`).get() as {
          epics: string;
        }
      ).epics,
    ) as { id: string; title: string; open: number }[];
  return { book, db, batches, pushes, settle, poked, tasks, status, summary };
}

test("a board change pokes /api/me only for the people whose rows changed, and not at all when none did", async () => {
  const f = fixture();
  const id = f.book.createEpic("Lançar o app", ["build", "deploy", "docs"]);
  await f.book.setEpicOwner(id, voce);
  await f.settle();
  f.poked();
  const [build, , docs] = f.tasks(id);

  // A new title for a task: nothing that /api/me reads changed (not the room's row, not a wait). No poke.
  f.book.updateTask(build!, "build do app");
  await f.settle();
  expect(f.poked()).toEqual([]);

  // A task starts: only the owner's thread wait changes (todo|0/3 → doing|0/3). Only the owner reads again.
  f.book.setStatus(build!, "doing");
  await f.settle();
  expect(f.poked()).toEqual([voce]);

  // A task done: the room's open count changes, which every member sees. Everyone reads again.
  f.book.setStatus(docs!, "done");
  await f.settle();
  expect(f.summary()).toEqual([{ id, title: "Lançar o app", open: 2 }]);
  expect(f.poked()).toEqual([ana, bia, voce]);

  // The same change again: D1 does not change, so no poke.
  f.book.setStatus(docs!, "done");
  await f.settle();
  expect(f.poked()).toEqual([]);
});

test("a task in review pokes only its owner", async () => {
  const f = fixture();
  const id = f.book.createEpic(
    "Contrato",
    [{ title: "revisar", owner: ana }],
    [ana],
  );
  await f.settle();
  f.poked();
  const [task] = f.tasks(id);
  f.book.setStatus(task!, "doing");
  await f.settle();
  f.poked();
  f.book.setStatus(task!, "review");
  await f.settle();
  expect(
    f.db.query(`SELECT ref, email FROM waits WHERE ref LIKE 't%'`).all(),
  ).toEqual([{ ref: `t${task}`, email: ana }]);
  expect(f.poked()).toEqual([ana]);
});

test("a D1 answer without change counts pokes everyone, as before", async () => {
  const f = fixture({ counts: false });
  const id = f.book.createEpic("Lançar o app", ["build"]);
  await f.settle();
  f.poked();
  f.book.updateTask(f.tasks(id)[0]!, "outro nome");
  await f.settle();
  expect(f.poked()).toEqual([ana, bia, voce]);
});

test("a burst of board changes goes out once, with the newest board; the statuses follow each change at once", async () => {
  const f = fixture();
  const id = f.book.createEpic("Migração", ["um", "dois", "três"]);
  await f.settle();
  f.poked();
  f.pushes.length = 0;
  f.batches.length = 0;
  const [one, two, three] = f.tasks(id);

  // Three moves in one turn. Each one moves the thread at once (an agent's next call reads it), in order.
  f.book.setStatus(one!, "doing");
  expect(f.status(id)).toBe("doing");
  f.book.setStatus(one!, "done");
  f.book.setStatus(two!, "done");
  expect(f.pushes).toEqual([]); // not out yet: the push waits for the burst
  await f.settle();

  // One push, one D1 write, one poke per member: all with the board after the third move.
  expect(f.pushes).toHaveLength(1);
  const pushed = f.pushes[0]!.changed!.find((e) => e.id === id)!;
  expect(
    (pushed.tasks as { id: string; status: string }[]).map((t) => [
      t.id,
      t.status,
    ]),
  ).toEqual([
    [one, "done"],
    [two, "done"],
    [three, "todo"],
  ]);
  expect(f.batches).toHaveLength(1);
  expect(f.summary()).toEqual([{ id, title: "Migração", open: 1 }]);
  expect(f.poked()).toEqual([ana, bia, voce]);

  // Changes spread over more than one window: each window goes out, and the last one is not lost.
  f.book.setStatus(three!, "doing");
  await new Promise((r) => setTimeout(r, 80));
  f.book.setStatus(three!, "done");
  await f.settle();
  expect(f.pushes).toHaveLength(3);
  const last = f.pushes[2]!.changed!.find((e) => e.id === id)!;
  expect(
    (last.tasks as { status: string }[]).every((t) => t.status === "done"),
  ).toBe(true);
  expect(f.status(id)).toBe("review");
  expect(f.summary()).toEqual([{ id, title: "Migração", open: 0 }]);

  // In one burst: a new task done moves the thread to review, then a person asks for more (doing). The person's
  // choice is the last one, so it stays, also in what goes out.
  const four = f.book.addTask(id, "quatro")!;
  f.book.setStatus(four, "done");
  expect(f.status(id)).toBe("review");
  f.book.setEpicStatus(id, "doing");
  await f.settle();
  expect(f.status(id)).toBe("doing");
  expect(f.pushes.at(-1)!.changed!.find((e) => e.id === id)!.status).toBe(
    "doing",
  );
});

test("flushDataflow sends a pending board change first", async () => {
  const f = fixture();
  const id = f.book.createEpic("Agora", ["um"]);
  expect(f.pushes).toEqual([]);
  await f.book.flushDataflow();
  expect(f.pushes).toHaveLength(1);
  expect(JSON.stringify(f.pushes[0])).toContain(id);
});

test("outbox: the newest doc of each doc wins; other docs stay", () => {
  const live = (event: Record<string, unknown>): PersonEvent =>
    ({ t: "live", book: "room01", event }) as PersonEvent;
  const box: PersonEvent[] = [];
  coalesce(box, live({ t: "doc", text: "sala 1", by: "yjs", epic: null }));
  coalesce(box, live({ t: "doc", epic: "e1", by: "yjs", stale: true }));
  coalesce(box, live({ t: "doc", text: "e2 v1", by: "yjs", epic: "e2" }));
  coalesce(box, live({ t: "doc", text: "sala 2", by: "tasks", epic: null }));
  coalesce(box, live({ t: "doc", text: "e1 inteiro", by: "yjs", epic: "e1" }));
  expect(box.map((e) => (e as { event: unknown }).event)).toEqual([
    { t: "doc", text: "e2 v1", by: "yjs", epic: "e2" },
    { t: "doc", text: "sala 2", by: "tasks", epic: null },
    { t: "doc", text: "e1 inteiro", by: "yjs", epic: "e1" },
  ]);
  // Another room's doc in the same box is another doc.
  coalesce(box, {
    t: "live",
    book: "room02",
    event: { t: "doc", text: "outra sala", by: "yjs", epic: null },
  } as PersonEvent);
  expect(box).toHaveLength(4);
});
