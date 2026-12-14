// One thread per message (Gimenes #5068): room 8614238b3cdf #436 got two, a start_thread with backlog and
// from_message_id skipped the check. Every way to make a thread from a message gives back the one it has, one after
// the other and at the same time, and the storage refuses a second (Book.requireOneThreadPerMessage). The actual Book
// over an in-memory SQLite (bun:sqlite) standing in for the Durable Object's storage. D1, alarms and AI are fakes.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { encodeCall } from "../shared/jsonRpc";
import type { RoomCommand } from "../shared/commands";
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
const email = "member@example.test";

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
function fixture(db = new Database(":memory:")) {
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
  const frames: string[] = [];
  const ws = { readyState: 1, send: (frame: string) => frames.push(frame) };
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
    getWebSockets: () => [ws],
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
  book.set("book_id", "abcdef");
  book.wakeAt = async () => {};
  book.members = async () => [email];
  let rpc = 0;
  const run = async (command: RoomCommand) => {
    const id = `r-${++rpc}`;
    await book.webSocketMessage(
      ws as unknown as WebSocket,
      encodeCall(command, id),
    );
    const reply = frames
      .map(
        (frame) =>
          JSON.parse(frame) as { id?: string; error?: { message: string } },
      )
      .find((frame) => frame.id === id);
    if (!reply) throw Error("no reply");
    return reply.error
      ? { ok: false as const, error: reply.error.message }
      : { ok: true as const };
  };
  book.suggestThreadTitle = async () => null;
  book.agentOpenDoc = async () => ({ ok: true, opened_in_tabs: 0, note: "" });
  const threads = (msg: number) =>
    (
      db
        .query(`SELECT id FROM epics WHERE from_msg = ? ORDER BY ts`)
        .all(msg) as { id: string }[]
    ).map((r) => r.id);
  return { db, book, run, threads };
}
type Started = { ok: boolean; epic_id: string };
const startThread = (
  f: ReturnType<typeof fixture>,
  from: number,
  title: string,
  backlog = false,
) =>
  f.book.agentEpic(
    "abcdef",
    email,
    title,
    "",
    [title],
    "Claude Opus 5.5",
    from,
    "claude",
    backlog,
  ) as Promise<Started>;
const ask = (f: ReturnType<typeof fixture>, text = "faz um hit novo?") =>
  f.book.addMessage("main", email, text).id;

test("the app's thread from a message: a second click (another id) is refused, one after the other and at once", async () => {
  const f = fixture();
  const m = ask(f);
  expect(
    await f.run({ t: "epic", title: "Hit", from: m, id: "aaaa0001" }),
  ).toEqual({ ok: true });
  expect(
    await f.run({ t: "epic", title: "Hit", from: m, id: "aaaa0002" }),
  ).toEqual({
    ok: false,
    error: "this message already has a thread",
  });
  expect(f.threads(m)).toEqual(["aaaa0001"]);

  const n = ask(f, "e outro?");
  const both = await Promise.all([
    f.run({ t: "epic", title: "Outro", from: n, id: "bbbb0001" }),
    f.run({ t: "epic", title: "Outro", from: n, id: "bbbb0002" }),
  ]);
  expect(both.filter((r) => r.ok)).toHaveLength(1);
  expect(f.threads(n)).toHaveLength(1);
});

test("start_thread with from_message_id gives back the thread the message has, one after the other and at once", async () => {
  const f = fixture();
  const m = ask(f);
  const a = await startThread(f, m, "Música: hit");
  const b = await startThread(f, m, "Música: outro hit");
  expect(b.epic_id).toBe(a.epic_id);
  expect(f.threads(m)).toEqual([a.epic_id]);

  const n = ask(f, "e outro?");
  const [c, d] = await Promise.all([
    startThread(f, n, "Um"),
    startThread(f, n, "Dois"),
  ]);
  expect(d.epic_id).toBe(c.epic_id);
  expect(f.threads(n)).toEqual([c.epic_id]);
});

test("a backlog start_thread with from_message_id gives back the message's thread (room 8614238b3cdf #436)", async () => {
  const f = fixture();
  const m = ask(f);
  expect(
    await f.run({ t: "epic", title: "Hit", from: m, id: "aaaa0001" }),
  ).toEqual({ ok: true });
  const later = await startThread(f, m, "Música: outro hit", true);
  expect(later).toMatchObject({ ok: true, epic_id: "aaaa0001" });
  expect(f.threads(m)).toEqual(["aaaa0001"]);

  // A backlog thread first, then the app and start_thread.
  const n = ask(f, "e outro?");
  const first = await startThread(f, n, "Backlog", true);
  expect(
    await f.run({ t: "epic", title: "X", from: n, id: "bbbb0001" }),
  ).toMatchObject({ ok: false });
  expect((await startThread(f, n, "Y")).epic_id).toBe(first.epic_id);
  expect(f.threads(n)).toEqual([first.epic_id]);

  // At once.
  const o = ask(f, "mais um?");
  const all = await Promise.all([
    startThread(f, o, "A", true),
    startThread(f, o, "B"),
    startThread(f, o, "C", true),
    f.run({ t: "epic", title: "D", from: o, id: "cccc0001" }),
  ]);
  expect(f.threads(o)).toHaveLength(1);
  const [only] = f.threads(o);
  for (const r of all.slice(0, 3)) expect((r as Started).epic_id).toBe(only);
});

test("an ack's thread (workThread) and the answer thread are the message's one thread, whoever comes second", async () => {
  const f = fixture();
  const m = ask(f);
  f.book.agentAck("abcdef", "claude", email, "Claude Opus 5.5", m);
  const [auto] = f.threads(m);
  expect(auto).toBeTruthy();
  f.book.agentAck("abcdef", "claude", email, "Claude Opus 5.5", m);
  await f.book.makeAnswerThread(m, email, "faz um hit novo?");
  expect(
    await f.run({ t: "epic", title: "Hit", from: m, id: "aaaa0001" }),
  ).toMatchObject({ ok: false });
  expect((await startThread(f, m, "Hit", true)).epic_id).toBe(auto);
  expect((await startThread(f, m, "Hit")).epic_id).toBe(auto);
  expect(f.threads(m)).toEqual([auto]);

  const n = ask(f, "por que o CAC subiu?");
  await Promise.all([
    f.book.makeAnswerThread(n, email, "por que o CAC subiu?"),
    f.book.makeAnswerThread(n, email, "por que o CAC subiu?"),
    startThread(f, n, "CAC", true),
    startThread(f, n, "CAC"),
    f.run({ t: "epic", title: "CAC", from: n, id: "bbbb0001" }),
    Promise.resolve().then(() =>
      f.book.agentAck("abcdef", "claude", email, "Claude Opus 5.5", n),
    ),
  ]);
  expect(f.threads(n)).toHaveLength(1);
});

test("a killed thread still holds its message: the app's click makes no second one", async () => {
  const f = fixture();
  const m = ask(f);
  expect(
    await f.run({ t: "epic", title: "Hit", from: m, id: "aaaa0001" }),
  ).toEqual({ ok: true });
  f.book.killThread("aaaa0001", email);
  expect(
    await f.run({ t: "epic", title: "Hit", from: m, id: "aaaa0002" }),
  ).toMatchObject({ ok: false });
  expect((await startThread(f, m, "Hit")).ok).toBe(false);
  expect(f.threads(m)).toEqual(["aaaa0001"]);
});

test("the storage refuses a second thread on a message, and a room that already has two keeps them", () => {
  const f = fixture();
  const m = ask(f);
  f.db
    .query(
      `INSERT INTO epics (id, title, ts, from_msg, owner) VALUES ('e1', 'A', 1, ?, ?)`,
    )
    .run(m, email);
  expect(() =>
    f.db
      .query(
        `INSERT INTO epics (id, title, ts, from_msg, owner) VALUES ('e2', 'B', 2, ?, ?)`,
      )
      .run(m, email),
  ).toThrow("this message already has a thread");
  const n = ask(f, "outra");
  f.db
    .query(
      `INSERT INTO epics (id, title, ts, from_msg, owner) VALUES ('e3', 'C', 3, ?, ?)`,
    )
    .run(n, email);
  expect(() =>
    f.db.query(`UPDATE epics SET from_msg = ? WHERE id = 'e3'`).run(m),
  ).toThrow("this message already has a thread");
  // Before this fix: two threads on one message. The room opens (the schema runs again) and keeps both.
  f.db.exec(`DROP TRIGGER epics_one_per_msg_insert`);
  f.db
    .query(
      `INSERT INTO epics (id, title, ts, from_msg, owner) VALUES ('e4', 'D', 4, ?, ?)`,
    )
    .run(m, email);
  const g = fixture(f.db);
  expect(g.threads(m)).toEqual(["e1", "e4"]);
  expect(() =>
    g.db
      .query(
        `INSERT INTO epics (id, title, ts, from_msg, owner) VALUES ('e5', 'E', 5, ?, ?)`,
      )
      .run(m, email),
  ).toThrow("this message already has a thread");
});
