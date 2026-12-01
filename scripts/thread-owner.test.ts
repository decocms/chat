// A thread is owned by the person who wrote the message it starts from, never by whoever made it (Gimenes, Dec 2026:
// Pedro's message 7616 became a thread owned by Gimenes, whose agent called start_thread). The actual Book over an
// in-memory SQLite (bun:sqlite) standing in for the Durable Object's storage. D1, alarms and AI are fakes.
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
const gimenes = "gimenes@example.test";
const pedro = "pedro@example.test";
const viktor = "viktor@example.test";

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
/** A room with three members; its socket is Gimenes's tab. `db`: reuse a room's storage (a restart). */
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
    getTags: () => [gimenes],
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
  book.members = async () => [gimenes, pedro, viktor];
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
  const owner = (id: string) =>
    (
      db.query(`SELECT owner FROM epics WHERE id = ?`).get(id) as {
        owner: string | null;
      } | null
    )?.owner;
  return { book, run, owner, db };
}
/** start_thread by `email`'s agent. */
async function startThread(
  f: ReturnType<typeof fixture>,
  email: string,
  title: string,
  opts: {
    from?: number;
    agent?: string;
    backlog?: boolean;
    answer?: boolean;
    placement?: "same" | "sibling" | "child";
  } = {},
) {
  const out = await f.book.agentEpic(
    "abcdef",
    email,
    title,
    "goal",
    ["Fazer"],
    "Claude",
    opts.from,
    opts.agent ?? "",
    opts.backlog ?? false,
    opts.answer ?? false,
    opts.placement,
  );
  if (!out.ok || !("epic_id" in out))
    throw Error(`no epic: ${JSON.stringify(out)}`);
  return out.epic_id as string;
}

test("start_thread by Gimenes's agent from Pedro's message: Pedro owns the thread (the b2138cb4 case)", async () => {
  const f = fixture();
  const ask = f.book.addMessage(
    "main",
    pedro,
    "dá pra exportar o relatório em csv?",
  );
  const id = await startThread(f, gimenes, "Exportar CSV", {
    from: ask.id,
    agent: "g1",
  });
  expect(f.owner(id)).toBe(pedro);
});

test("ack, then start_thread with no from_message_id (the request the agent took): still Pedro's", async () => {
  const f = fixture();
  const ask = f.book.addMessage("main", pedro, "o deploy quebrou de novo");
  expect(
    f.book.agentAck("abcdef", "g1", gimenes, "Claude", ask.id, "doing").ok,
  ).toBe(true);
  const id = await startThread(f, gimenes, "Deploy quebrado", { agent: "g1" });
  expect(f.owner(id)).toBe(pedro);
});

test("the ack auto-thread from Pedro's message is Pedro's, and start_thread by Gimenes's agent keeps it Pedro's", async () => {
  const f = fixture();
  const ask = f.book.addMessage("main", pedro, "refazer a home");
  const ack = f.book.agentAck("abcdef", "p1", pedro, "Claude", ask.id, "doing");
  const auto = (ack as { thread?: string }).thread;
  if (!auto) throw Error("no auto thread");
  expect(f.owner(auto)).toBe(pedro);
  expect(
    await startThread(f, gimenes, "Home nova", { from: ask.id, agent: "g1" }),
  ).toBe(auto);
  expect(f.owner(auto)).toBe(pedro);
});

test("an answer epic is the asker's: the router's answer thread and an agent's answer: true", async () => {
  const f = fixture();
  const q = f.book.addMessage("main", pedro, "por que o CAC subiu?");
  await f.book.makeAnswerThread(q.id, pedro, "por que o CAC subiu?");
  const [routed] = f.book.epicsFrom(q.id);
  expect(f.owner(routed.id)).toBe(pedro);
  const q2 = f.book.addMessage("main", pedro, "quanto custa o plano anual?");
  const answer = await startThread(f, gimenes, "Plano anual", {
    from: q2.id,
    agent: "g1",
    answer: true,
  });
  expect(f.owner(answer)).toBe(pedro);
});

test("a sibling thread starts from the agent's own line, but the request's author owns it", async () => {
  const f = fixture();
  const parent = await startThread(f, pedro, "Onboarding", { agent: "p1" });
  const ask = f.book.addMessage(
    parent,
    pedro,
    "e também precisamos de um email de boas-vindas",
  );
  const sibling = await startThread(f, gimenes, "Email de boas-vindas", {
    from: ask.id,
    agent: "g1",
    placement: "sibling",
  });
  expect(sibling).not.toBe(parent);
  expect(f.owner(sibling)).toBe(pedro);
});

test("a thread from its own line is its maker's; from @vibe's line, the person who made it; backlog has none", async () => {
  const f = fixture();
  expect(f.owner(await startThread(f, gimenes, "Limpar o board"))).toBe(
    gimenes,
  );
  const vibe = f.book.addMessage("main", "ai", "3 threads paradas há 2 dias");
  expect(
    await f.run({
      t: "epic",
      title: "Threads paradas",
      from: vibe.id,
      id: "aaaa0001",
    }),
  ).toEqual({ ok: true });
  expect(f.owner("aaaa0001")).toBe(gimenes);
  const ask = f.book.addMessage("main", pedro, "um dia: dark mode");
  expect(
    f.owner(
      await startThread(f, gimenes, "Dark mode", {
        from: ask.id,
        backlog: true,
      }),
    ),
  ).toBeNull();
});

test("Nova thread from Pedro's message in the app, clicked by Gimenes: Pedro's", async () => {
  const f = fixture();
  const ask = f.book.addMessage("main", pedro, "revisar contrato");
  const create: RoomCommand = {
    t: "epic",
    title: "Contrato",
    from: ask.id,
    id: "bbbb0001",
  };
  expect(await f.run(create)).toEqual({ ok: true });
  expect(f.owner("bbbb0001")).toBe(pedro);
  // The same id again is a retry: nothing twice, no error.
  expect(await f.run(create)).toEqual({ ok: true });
});

test("an owner can't be passed at creation: agentEpic takes none, and the database refuses a wrong one", async () => {
  const f = fixture();
  const ask = f.book.addMessage("main", pedro, "trocar o logo");
  const id = await startThread(f, gimenes, "Logo", {
    from: ask.id,
    agent: "g1",
  });
  expect(f.owner(id)).toBe(pedro);
  // Any write that gives a thread another person than its origin's author fails in the database itself.
  expect(() =>
    f.db
      .query(
        `INSERT INTO epics (id, title, ts, from_msg, owner) VALUES ('x1', 'X', 1, ?, ?)`,
      )
      .run(ask.id, gimenes),
  ).toThrow(/owned by the person who wrote/);
  expect(() =>
    f.db.query(`UPDATE epics SET owner = ? WHERE id = ?`).run(gimenes, id),
  ).toThrow(/owned by the person who wrote/);
  expect(f.owner(id)).toBe(pedro);
});

test("update_thread owner (and the thread bar) still reassigns, explicitly", async () => {
  const f = fixture();
  const ask = f.book.addMessage("main", pedro, "migrar o banco");
  const id = await startThread(f, gimenes, "Migração", {
    from: ask.id,
    agent: "g1",
  });
  expect(
    await f.book.agentEdit("abcdef", gimenes, "update_thread", {
      epic_id: id,
      owner: viktor,
    }),
  ).toMatchObject({ ok: true });
  expect(f.owner(id)).toBe(viktor);
  expect(await f.run({ t: "epic.owner", id, owner: gimenes })).toEqual({
    ok: true,
  });
  expect(f.owner(id)).toBe(gimenes);
  expect(await f.run({ t: "epic.owner", id, owner: "" })).toEqual({
    ok: true,
  });
  expect(f.owner(id)).toBeNull();
});

test("the migration gives a wrong owner back to the origin's author and leaves explicit, unowned and @vibe ones", () => {
  const db = new Database(":memory:");
  fixture(db); // the schema; then the room as it was before this change ran
  db.exec(
    `DROP TRIGGER epics_owner_insert; DROP TRIGGER epics_owner_update; DELETE FROM meta WHERE k = 'thread_owner_v1';`,
  );
  const msg = (
    thread: string,
    author: string,
    kind: string | null = null,
    reply: number | null = null,
  ) =>
    (
      db
        .query(
          `INSERT INTO messages (thread, author, text, ts, kind, reply_to) VALUES (?, ?, 'x', 1, ?, ?) RETURNING id`,
        )
        .get(thread, author, kind, reply) as { id: number }
    ).id;
  const epic = (
    id: string,
    from: number,
    owner: string | null,
    set: number | null = null,
  ) =>
    db
      .query(
        `INSERT INTO epics (id, title, ts, from_msg, owner, owner_set) VALUES (?, ?, 1, ?, ?, ?)`,
      )
      .run(id, id, from, owner, set);
  epic("wrong", msg("main", pedro), gimenes); // the bug: Gimenes's agent made it -> Pedro
  epic("moved", msg("main", pedro), viktor, 1); // reassigned (update_thread owner) -> stays Viktor
  epic("right", msg("main", pedro), pedro); // already right -> untouched
  epic("unowned", msg("main", pedro), null); // backlog -> stays without owner
  epic("vibe", msg("main", "ai"), gimenes); // @vibe's line has no person -> stays Gimenes
  const inThread = msg("right", pedro);
  epic("sibling", msg("main", gimenes, "agent", inThread), gimenes); // an agent's line that links Pedro's request -> Pedro
  const f = fixture(db); // the room starts again: the migration runs once
  expect(
    ["wrong", "moved", "right", "unowned", "vibe", "sibling"].map((id) => [
      id,
      f.owner(id),
    ]),
  ).toEqual([
    ["wrong", pedro],
    ["moved", viktor],
    ["right", pedro],
    ["unowned", null],
    ["vibe", gimenes],
    ["sibling", pedro],
  ]);
  // It touched exactly the 2 wrong rows of the 6, records the count, and does not run again.
  expect(f.book.get("thread_owner_v1")).toBe("2");
  expect(fixture(db).book.get("thread_owner_v1")).toBe("2");
});
