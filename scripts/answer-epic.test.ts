// An answer epic never stays on "Claude está escrevendo" (Gui #4210): the actual Book over an in-memory SQLite
// (bun:sqlite) standing in for the Durable Object's storage. D1, alarms and AI are fakes.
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
function fixture(seed?: (db: Database) => void) {
  const db = new Database(":memory:");
  seed?.(db);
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
  // The D1 writes that ran (track() events among them): the query and its values.
  const d1: { query: string; values: unknown[] }[] = [];
  const statement = (query: string) => {
    const bound = (...values: unknown[]) => ({
      run: async () => {
        d1.push({ query, values });
        return { meta: { changes: 0 } };
      },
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
  const messages = () =>
    db
      .query(
        `SELECT id, thread, author, kind, via, text, reply_to FROM messages ORDER BY id`,
      )
      .all() as {
      id: number;
      thread: string;
      author: string;
      kind: string | null;
      via: string | null;
      text: string;
      reply_to: number | null;
    }[];
  const epic = (id: string) =>
    db
      .query(`SELECT id, title, owner, from_msg FROM epics WHERE id = ?`)
      .get(id) as {
      id: string;
      title: string;
      owner: string | null;
      from_msg: number | null;
    } | null;
  return { book, run, messages, epic, db, d1 };
}

// The Circulei case: a question became an answer epic, and the Claude answered with reply_to in main.
async function question(
  f: ReturnType<typeof fixture>,
  text = "pras clientes? não entendi",
) {
  const q = f.book.addMessage("main", email, text);
  const made = await f.book.agentEpic(
    "abcdef",
    email,
    text,
    "",
    ["Responder no doc"],
    "Claude",
    q.id,
    "a1",
    false,
    true,
  );
  if (!made.ok || !("epic_id" in made)) throw Error("no epic");
  return { q: q.id, epic: made.epic_id as string };
}

test("a reply to the question goes into its answer epic and fills the empty doc", async () => {
  const f = fixture();
  const { q, epic } = await question(f);
  expect(f.book.answerPending(epic)).toBe(true);
  const ack = f.book.agentAck("abcdef", "a1", email, "Claude", q);
  expect(ack).toMatchObject({ ok: true, answer_thread: epic });
  const posted = await f.book.agentPost(
    "abcdef",
    email,
    "É o painel que o cliente vê na loja.",
    "",
    [],
    "Claude",
    false,
    false,
    q,
  );
  expect(posted.ok).toBe(true);
  expect(f.messages().at(-1)).toMatchObject({ thread: epic, reply_to: q });
  expect(f.book.answerPending(epic)).toBe(false);
  expect(f.book.get(`doc:${epic}`)).toContain(
    "É o painel que o cliente vê na loja.",
  );
});

test("a progress post in the epic does not count as the answer", async () => {
  const f = fixture();
  const { epic } = await question(f);
  await f.book.agentPost("abcdef", email, "Pesquisando…", epic, [], "Claude");
  expect(f.book.answerPending(epic)).toBe(true);
});

test("an answer epic does not go to review while its doc waits for the answer", async () => {
  const f = fixture();
  const { epic } = await question(f);
  f.db
    .query(`UPDATE tasks SET status = 'done', done = 1 WHERE epic_id = ?`)
    .run(epic);
  f.book.autoReview();
  expect(status(f, epic)).toEqual({ done: 0, status: "todo" });
});

const status = (f: ReturnType<typeof fixture>, id: string) => {
  const row = f.db
    .query(`SELECT done, status FROM epics WHERE id = ?`)
    .get(id) as { done: number | null; status: string | null };
  return { done: row.done ?? 0, status: row.status ?? "todo" };
};

test("a room from before the rename keeps its done threads: epics.archived becomes epics.done (Gimenes #4505)", () => {
  const f = fixture((db) => {
    db.exec(
      `CREATE TABLE epics (id TEXT PRIMARY KEY, title TEXT, ts INTEGER, archived INTEGER, status TEXT);
       CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT);
       INSERT INTO meta (k, v) VALUES ('epic_status_v2', '1');
       INSERT INTO epics (id, title, ts, archived, status) VALUES ('d', 'Feita', 1, 1, 'done'), ('k', 'Reaberta', 2, -1, 'doing'), ('o', 'Aberta', 3, 0, 'todo');`,
    );
  });
  const cols = (
    f.db.query(`PRAGMA table_info(epics)`).all() as { name: string }[]
  ).map((c) => c.name);
  expect(cols).toContain("done");
  expect(cols).not.toContain("archived");
  expect(status(f, "d")).toEqual({ done: 1, status: "done" });
  expect(status(f, "k")).toEqual({ done: -1, status: "doing" });
  expect(status(f, "o")).toEqual({ done: 0, status: "todo" });
  const byId = Object.fromEntries(f.book.epics().map((e) => [e.id, e]));
  expect([byId.d?.done, byId.d?.status, byId.k?.done, byId.k?.kept]).toEqual([
    true,
    "done",
    false,
    true,
  ]);
});

test("a thread goes todo → doing → review on its own, and never to done (Gimenes #4247)", () => {
  const f = fixture();
  const id = f.book.createEpic("Trabalho", ["Um", "Dois"]);
  expect(status(f, id)).toEqual({ done: 0, status: "todo" });
  const [one, two] = (
    f.db
      .query(`SELECT id FROM tasks WHERE epic_id = ? ORDER BY ts`)
      .all(id) as { id: string }[]
  ).map((row) => row.id);
  f.book.setStatus(one!, "doing");
  expect(status(f, id)).toEqual({ done: 0, status: "doing" });
  f.book.setStatus(one!, "done");
  f.book.setStatus(two!, "done");
  expect(status(f, id)).toEqual({ done: 0, status: "review" });
  // Someone asks for more: doing stays while the old round is still all done.
  f.book.setEpicStatus(id, "doing");
  expect(status(f, id)).toEqual({ done: 0, status: "doing" });
  // A new task, then done again: review again.
  const three = f.book.addTask(id, "Três")!;
  f.book.setStatus(three, "done");
  expect(status(f, id)).toEqual({ done: 0, status: "review" });
});

test('a person sending "Mark as done" marks the thread done; writing in a done thread opens it again (Gimenes #4249)', () => {
  const f = fixture();
  const id = f.book.createEpic("Trabalho", ["Um"]);
  f.book.addMessage(id, email, "Mark as done");
  f.book.personWrote(id, "Mark as done");
  expect(status(f, id)).toEqual({ done: 1, status: "done" });
  f.book.addMessage(id, email, "faltou uma coisa");
  f.book.personWrote(id, "faltou uma coisa");
  expect(status(f, id)).toEqual({ done: 0, status: "doing" });
  // Another message is just a message: it does not mark done.
  f.book.personWrote(id, "mark as done when the PR merges");
  expect(status(f, id)).toEqual({ done: 0, status: "doing" });
});

test("the migration: done or dismissed is done, open with nothing started is todo, the rest is review (Gimenes #4251)", () => {
  const f = fixture();
  const row = (
    id: string,
    done: number | null,
    chosen: string | null,
    tasks: string[],
  ) => {
    f.db
      .query(
        `INSERT INTO epics (id, title, ts, done, status, from_msg) VALUES (?, ?, 1, ?, ?, ?)`,
      )
      .run(
        id,
        id,
        done,
        chosen,
        f.book.threadOrigin({ author: "ai" }, undefined, id),
      );
    tasks.forEach((task, i) =>
      f.db
        .query(
          `INSERT INTO tasks (id, epic_id, title, ts, done, status) VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(`${id}${i}`, id, task, i, task === "done" ? 1 : 0, task),
    );
  };
  row("arch", 1, null, ["done"]);
  row("dism", 1, "dismissed", ["todo"]);
  row("kept", -1, null, ["done"]);
  row("fresh", 0, null, ["todo"]);
  row("prod", 0, null, ["todo", "doing"]);
  row("alldone", null, null, ["done", "done"]);
  f.db.query(`DELETE FROM meta WHERE k = 'epic_status_v2'`).run();
  f.book.migrateEpicStatus();
  expect(status(f, "arch")).toEqual({ done: 1, status: "done" });
  expect(status(f, "dism")).toEqual({ done: 1, status: "done" });
  expect(status(f, "kept")).toEqual({ done: 0, status: "review" });
  expect(status(f, "fresh")).toEqual({ done: 0, status: "todo" });
  expect(status(f, "prod")).toEqual({ done: 0, status: "review" });
  expect(status(f, "alldone")).toEqual({ done: 0, status: "review" });
  // Once: a later change of status is not undone by the next start.
  f.book.setEpicStatus("alldone", "doing");
  f.book.migrateEpicStatus();
  f.book.autoReview();
  expect(status(f, "alldone")).toEqual({ done: 0, status: "doing" });
});

test("an agent's delivery puts the thread in review, not done", async () => {
  const f = fixture();
  const id = f.book.createEpic("Trabalho", ["Um"]);
  await f.book.agentPost(
    "abcdef",
    email,
    "Pronto, testei.",
    id,
    [],
    "Claude",
    true,
  );
  expect(status(f, id)).toEqual({ done: 0, status: "review" });
});

test("an answer epic still empty after 10 minutes gets one reminder for who asked", async () => {
  const f = fixture();
  const { epic } = await question(f);
  const created = (
    f.db.query(`SELECT ts FROM epics WHERE id = ?`).get(epic) as { ts: number }
  ).ts;
  expect(f.book.nudgeUnanswered(created + 60_000)).toBe(created + 10 * 60_000);
  f.book.nudgeUnanswered(created + 11 * 60_000);
  f.book.nudgeUnanswered(created + 12 * 60_000);
  const nudges = f.db
    .query(
      `SELECT thread, author, tag, for_who FROM messages WHERE tag = 'reminder'`,
    )
    .all();
  expect(nudges).toEqual([
    { thread: epic, author: "ai", tag: "reminder", for_who: email },
  ]);
});

test("an answer epic that became work, or a question older than a day, is not held or nudged", async () => {
  const f = fixture();
  const { epic } = await question(f);
  f.db
    .query(
      `INSERT INTO tasks (id, epic_id, title, done, ts) VALUES ('t-extra', ?, 'Remover o botão', 0, 0)`,
    )
    .run(epic);
  expect(f.book.answerPending(epic)).toBe(false);
  const old = await question(f, "uma pergunta antiga sobre o perfil");
  const created = (
    f.db.query(`SELECT ts FROM epics WHERE id = ?`).get(old.epic) as {
      ts: number;
    }
  ).ts;
  f.book.nudgeUnanswered(created + 2 * 864e5);
  expect(
    f.db.query(`SELECT 1 FROM messages WHERE tag = 'reminder'`).all(),
  ).toEqual([]);
});

test("an agent that starts on a request in a thread moves the thread to doing (Gimenes #4368)", async () => {
  const f = fixture();
  const { epic } = await question(f);
  const status = () =>
    (
      f.db.query(`SELECT status FROM epics WHERE id = ?`).get(epic) as {
        status: string;
      }
    ).status;
  f.db.query(`UPDATE epics SET status = 'todo' WHERE id = ?`).run(epic);
  // An ack in main does not touch a thread.
  const inMain = f.book.addMessage("main", email, "e o resto?");
  f.book.agentAck("abcdef", "a1", email, "Claude", inMain.id);
  expect(status()).toBe("todo");
  // An ack that is not doing does not move it.
  const ask = f.book.addMessage(epic, email, "faz o deploy");
  f.book.agentAck("abcdef", "a1", email, "Claude", ask.id, "idle");
  expect(status()).toBe("todo");
  f.book.agentAck("abcdef", "a1", email, "Claude", ask.id, "doing");
  expect(status()).toBe("doing");
  // A thread a person moved on (review) keeps its status.
  f.db.query(`UPDATE epics SET status = 'review' WHERE id = ?`).run(epic);
  f.book.agentAck("abcdef", "a1", email, "Claude", ask.id, "doing");
  expect(status()).toBe("review");
});

test("read_room gives each message its thread's id, so two threads with one title are not confused (@vibe #4571)", async () => {
  const f = fixture();
  const a = f.book.createEpic("Mesmo título", ["Um"]);
  const b = f.book.createEpic("Mesmo título", ["Um"]);
  const inA = f.book.addMessage(a, email, "vamos?");
  const inB = f.book.addMessage(b, email, "vamos?");
  f.book.addMessage("main", email, "e o resto?");
  const read = await f.book.agentRead("abcdef", 0, email);
  const byId = new Map(read.messages.map((m) => [m.id, m]));
  expect(byId.get(inA.id)).toMatchObject({
    thread: "epic: Mesmo título",
    epic_id: a,
  });
  expect(byId.get(inB.id)).toMatchObject({
    thread: "epic: Mesmo título",
    epic_id: b,
  });
  expect(read.messages.find((m) => m.text === "e o resto?")?.epic_id).toBe(
    "main",
  );
  // The messages nobody acked yet say which thread too.
  expect(read.unacked?.map((m) => m.epic_id)).toEqual([a, b, "main"]);
});

// Gui #4562: main is almost only thread starts. A request taken by its person's Claude opens its thread.
test("an ack on the person's own request in main opens its thread, and start_thread fills that one", async () => {
  const f = fixture();
  const req = f.book.addMessage("main", email, "coloca o email abaixo do nome");
  const ack = f.book.agentAck("abcdef", "a1", email, "Claude", req.id);
  const thread = (ack as { thread?: string }).thread ?? "";
  expect(thread).toMatch(/^[0-9a-f]{8}$/);
  expect(f.epic(thread)).toMatchObject({
    from_msg: req.id,
    owner: email,
    title: "coloca o email abaixo do nome",
  });
  // Acking again does not open a second one.
  expect(
    f.book.agentAck("abcdef", "a1", email, "Claude", req.id),
  ).not.toHaveProperty("thread");
  const made = await f.book.agentEpic(
    "abcdef",
    email,
    "Email embaixo do nome",
    "Gui pediu",
    ["PR", "Conferir em prod"],
    "Claude",
    req.id,
    "a1",
  );
  expect(made).toMatchObject({
    ok: true,
    epic_id: thread,
    tasks: [{ title: "PR" }, { title: "Conferir em prod" }],
  });
  expect(f.epic(thread)?.title).toBe("Email embaixo do nome");
  // A reply in main to that request goes into its thread.
  await f.book.agentPost(
    "abcdef",
    email,
    "PR aberto",
    "main",
    [],
    "Claude",
    false,
    false,
    req.id,
  );
  expect(f.messages().at(-1)).toMatchObject({ thread, reply_to: req.id });
});

test("an ack opens no thread for someone else's message, a thread message, or idle", () => {
  const f = fixture();
  const theirs = f.book.addMessage(
    "main",
    "other@example.test",
    "pedido de outra pessoa",
  );
  expect(
    f.book.agentAck("abcdef", "a1", email, "Claude", theirs.id),
  ).not.toHaveProperty("thread");
  const mine = f.book.addMessage("main", email, "ok, valeu");
  expect(
    f.book.agentAck("abcdef", "a1", email, "Claude", mine.id, "idle"),
  ).not.toHaveProperty("thread");
  expect(f.db.query(`SELECT COUNT(*) AS n FROM epics`).get()).toEqual({ n: 0 });
});

test("the sidebar's thread menu marks a thread done with its open tasks, and opens it again; the event says menu", async () => {
  const f = fixture();
  const id = f.book.createEpic("Trabalho", ["Um", "Dois"]);
  const tasks = () =>
    f.db
      .query(`SELECT done, status FROM tasks WHERE epic_id = ? ORDER BY ts`)
      .all(id);
  expect(
    await f.run({ t: "epic.status", id, status: "done", via: "menu" }),
  ).toEqual({ ok: true });
  expect(status(f, id)).toEqual({ done: 1, status: "done" });
  expect(tasks()).toEqual([
    { done: 1, status: "done" },
    { done: 1, status: "done" },
  ]);
  expect(
    await f.run({ t: "epic.status", id, status: "doing", via: "menu" }),
  ).toEqual({ ok: true });
  expect(status(f, id)).toEqual({ done: 0, status: "doing" });
  // The status pill sends no via: its events stay "app".
  await f.run({ t: "epic.status", id, status: "review" });
  await Promise.resolve();
  const vias = f.d1
    .filter((row) => row.values[0] === "epic_status")
    .map(
      (row) =>
        JSON.parse(String(row.values[5])) as { via: string; status: string },
    )
    .map((dims) => `${dims.status}:${dims.via}`);
  expect(vias).toEqual(["done:menu", "doing:menu", "review:app"]);
  expect(
    await f.run({ t: "epic.status", id: "nope", status: "done", via: "menu" }),
  ).toEqual({
    ok: false,
    error: "unknown epic",
  });
});

// Gimenes #7403: a room had dozens of threads with no message in it (backlog epics, from_msg null).
test("every thread starts from a message: backlog epics too, old ones are backfilled, and the database refuses none", async () => {
  const f = fixture((db) => {
    db.exec(
      `CREATE TABLE epics (id TEXT PRIMARY KEY, title TEXT, ts INTEGER, from_msg INTEGER);
       CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, thread TEXT, author TEXT, text TEXT, ts INTEGER);
       INSERT INTO epics (id, title, ts, from_msg) VALUES ('old', 'Go-live: GTM', 5, NULL), ('gone', 'Sumida', 6, 999);`,
    );
  });
  const origin = (id: string) =>
    f.db
      .query(
        `SELECT m.thread, m.text, m.ts FROM epics e JOIN messages m ON m.id = e.from_msg WHERE e.id = ?`,
      )
      .get(id) as { thread: string; text: string; ts: number } | null;
  expect(origin("old")).toEqual({
    thread: "main",
    text: "**Go-live: GTM**",
    ts: 5,
  });
  expect(origin("gone")?.thread).toBe("main");
  const made = await f.book.agentEpic(
    "abcdef",
    email,
    "Go-live: TikTok",
    "pixel",
    ["Checar"],
    "Claude",
    undefined,
    "a1",
    true,
  );
  if (!made.ok || !("epic_id" in made)) throw Error("no epic");
  expect(origin(made.epic_id as string)?.thread).toBe("main");
  const plain = f.book.createEpic("Sem pedido");
  expect(origin(plain)?.text).toBe("**Sem pedido**");
  expect(() =>
    f.db.exec(`INSERT INTO epics (id, title, ts) VALUES ('x', 'X', 1)`),
  ).toThrow(/from_msg/);
  expect(() =>
    f.db.exec(`UPDATE epics SET from_msg = NULL WHERE id = 'old'`),
  ).toThrow(/from_msg/);
  expect(
    f.db.query(`SELECT count(*) AS n FROM epics WHERE from_msg IS NULL`).get(),
  ).toEqual({ n: 0 });
});

test("the room's last line keeps the agent's room name (books.last_agent_name, the DM row's author)", async () => {
  const f = fixture();
  f.book.addMessage("main", email, "pronto", {
    kind: "agent",
    agentName: "bugmachine",
  });
  f.book.addMessage("main", email, "valeu");
  await new Promise((resolve) => setTimeout(resolve, 0));
  const touches = f.d1.filter((row) => row.query.includes("last_agent_name"));
  expect(touches.length).toBe(2);
  expect(touches[0]!.values[11]).toBe("bugmachine");
  expect(touches[1]!.values[11]).toBeNull();
  // The agent id beside it (refs plan, item 9): none given here.
  expect(touches[0]!.values[12]).toBeNull();
});
