// Reading a message clears the notification it made (PO #5172): the room's read point for you moving past an ask or
// mention (m<id>) deletes that wait, so every tab and device agrees, and your /api/me is poked. Work stays: a task in
// review (t<id>) and your Claude's questions (a/b) wait until done. The actual Book over in-memory SQLite; D1 is a
// second bun:sqlite database with the real waits/human_reads tables. Your own Claude's message makes a number for you
// only when it @mentions you (shared/threadForYou.ts unreadWaitTargets); other people's Claudes make none for you.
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
const { resolveRefs } = await import("../shared/refs");
/** The messages that wait on you (m<id>): reading them clears them. */
const messageWaits = (refs: string[]) =>
  refs.filter((ref) => ref.startsWith("m")).length;
const voce = "voce@example.com",
  other = "other@example.com";

function d1(db: Database) {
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
  return {
    prepare,
    batch: async (statements: { run: () => Promise<unknown> }[]) => {
      const out = [];
      for (const s of statements) out.push(await s.run());
      return out;
    },
  };
}

function fixture() {
  const room = new Database(":memory:"),
    db = new Database(":memory:");
  db.exec(`CREATE TABLE waits (book_id TEXT, ref TEXT, email TEXT, thread TEXT, topic TEXT, author TEXT, text TEXT, ts INTEGER, about TEXT, via TEXT, last_id INTEGER, PRIMARY KEY (book_id, ref, email));
    CREATE TABLE human_reads (email TEXT, book_id TEXT, last_id INTEGER, PRIMARY KEY (email, book_id));
    CREATE TABLE digest_items (email TEXT, book_id TEXT, msg_id INTEGER, thread TEXT, author TEXT, text TEXT, ts INTEGER, PRIMARY KEY (email, book_id, msg_id));
    CREATE TABLE events (name TEXT, path TEXT, visitor TEXT, country TEXT, user TEXT, dims TEXT, ts INTEGER);
    CREATE TABLE members (book_id TEXT, email TEXT, archived_at INTEGER);
    CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, handle TEXT, lang TEXT);
    CREATE TABLE books (id TEXT PRIMARY KEY, epics TEXT, title TEXT, owner TEXT, folder TEXT, summary TEXT, updated_at INTEGER,
      last_by TEXT, last_text TEXT, last_deleted INTEGER, last_agent INTEGER, last_agent_name TEXT, last_agent_agent_id TEXT, last_msg_id INTEGER,
      last_human_id INTEGER, last_agent_id INTEGER, last_news_id INTEGER, archived_at INTEGER, archived_by TEXT);
    INSERT INTO books (id, title) VALUES ('room01', 'Produto');`);
  db.query(
    `INSERT INTO members (book_id, email) VALUES ('room01', ?), ('room01', ?)`,
  ).run(voce, other);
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
      const rows = statement.columnNames.length
        ? (statement.all(...params) as Record<string, unknown>[])
        : (statement.run(...params), []);
      return {
        toArray: () => rows,
        one: () => rows[0],
        rowsWritten: 0,
        [Symbol.iterator]: () => rows[Symbol.iterator](),
      };
    },
  };
  const poked: string[] = [];
  const ctx = {
    storage: { sql, getAlarm: async () => null, setAlarm: async () => {} },
    waitUntil: (p: unknown) => void Promise.resolve(p).catch(() => {}),
    getWebSockets: () => [],
    getTags: () => [],
    blockConcurrencyWhile: (fn: () => unknown) => fn(),
  };
  const book = new Book(
    ctx as unknown as ConstructorParameters<typeof Book>[0],
    {
      DB: d1(db),
      PEOPLE: {
        idFromName: (email: string) => email,
        get: (email: string) => ({
          fetch: async () => {
            poked.push(email);
            return new Response("ok");
          },
        }),
      },
    } as unknown as ConstructorParameters<typeof Book>[1],
  );
  book.set("book_id", "room01");
  const wait = (ref: string, email = voce) =>
    db
      .query(
        `INSERT INTO waits (book_id, ref, email, thread, topic, author, text, ts) VALUES ('room01', ?, ?, 'main', '', ?, ?, 1)`,
      )
      .run(ref, email, other, ref);
  const refs = (email = voce) =>
    (
      db
        .query(`SELECT ref FROM waits WHERE email = ? ORDER BY ref`)
        .all(email) as { ref: string }[]
    ).map((r) => r.ref);
  const held = (msg: number) =>
    db
      .query(
        `INSERT INTO digest_items (email, book_id, msg_id, thread, author, text, ts) VALUES (?, 'room01', ?, 'main', ?, 'hi', 1)`,
      )
      .run(voce, msg, other);
  const heldIds = () =>
    (
      db.query(`SELECT msg_id FROM digest_items ORDER BY msg_id`).all() as {
        msg_id: number;
      }[]
    ).map((r) => r.msg_id);
  return { book, wait, refs, poked, held, heldIds };
}

test("reading past a mention clears it; a task in review and Claude's questions stay", async () => {
  const f = fixture();
  for (const ref of ["m5", "m12", "t7", "a20", "b21"]) f.wait(ref);
  f.wait("m5", other);
  expect(messageWaits(f.refs())).toBe(2); // the room's red number: the two mentions
  await f.book.markRead([voce], 10);
  expect(f.refs()).toEqual(["a20", "b21", "m12", "t7"]); // m5 read; m12 is after the read point
  expect(f.refs(other)).toEqual(["m5"]); // someone else's read point did not move
  expect(f.poked).toEqual([voce]);
  expect(messageWaits(f.refs())).toBe(1);
  await f.book.markRead([voce], 12);
  expect(f.refs()).toEqual(["a20", "b21", "t7"]); // only work is left: the Inbox, no number on the room
  expect(messageWaits(f.refs())).toBe(0);
});

test("reading a held-back mention takes it out of the Inbox and the digest", async () => {
  const f = fixture();
  f.held(3);
  f.held(15);
  await f.book.markRead([voce], 10);
  expect(f.heldIds()).toEqual([15]);
  expect(f.poked).toEqual([voce]);
});

test("reading with nothing to clear does not poke the person", async () => {
  const f = fixture();
  f.wait("t7");
  await f.book.markRead([voce], 99);
  expect(f.refs()).toEqual(["t7"]);
  expect(f.poked).toEqual([]);
});

// Your own Claude speaking in a room is like someone mentioning you (Gimenes #5427): its message is an m<id> wait for
// you, the room's red number, until you read it. The real agent post path (Book.agentPost).
const settle = () => new Promise((r) => setTimeout(r, 20));
function quiet(f: ReturnType<typeof fixture>) {
  f.book.wakeAt = async () => {};
  f.book.markBusy = async () => {};
}

/** Who an @handle names, by the room's two people alone (the fixture has no agent seats). */
function handles(f: ReturnType<typeof fixture>) {
  f.book.refsOf = async (text: string, author: string) =>
    resolveRefs(
      text,
      {
        members: [voce, other],
        names: {},
        handles: { [voce]: "voce", [other]: "other" },
        agents: [],
      },
      author,
    );
}

test("your own Claude's line makes its conversation unread for you (u) only when it mentions you, until you read it", async () => {
  const f = fixture();
  quiet(f);
  handles(f);
  await f.book.agentPost("room01", voce, "Gerando o gráfico.");
  await settle();
  expect(f.refs()).toEqual([]); // a routine line: bold only
  const r = await f.book.agentPost(
    "room01",
    voce,
    "@voce pronto: o gráfico está no doc. Quer que eu publique?",
  );
  if (!("id" in r) || typeof r.id !== "number") throw Error(JSON.stringify(r));
  await settle();
  // One u for the conversation, not an m per line (ownAgentWait is gone).
  expect(f.refs()).toEqual(["umain"]);
  expect(f.refs(other)).toEqual([]); // nobody else's number: it is your Claude talking to you
  await f.book.readThreadFor("room01", voce, "main"); // you read the conversation
  expect(f.refs()).toEqual([]);
});

test("no number when you look at that conversation, or already read past it", async () => {
  const f = fixture();
  quiet(f);
  f.book.threadViewers = () => [voce];
  await f.book.agentPost("room01", voce, "Feito.");
  await settle();
  expect(f.refs()).toEqual([]);
  const g = fixture();
  quiet(g);
  g.book.readThread(voce, "main", 999);
  await g.book.agentPost("room01", voce, "Feito.");
  await settle();
  expect(g.refs()).toEqual([]);
});

test("someone else's Claude talking makes no number for you", async () => {
  const f = fixture();
  quiet(f);
  const r = await f.book.agentPost(
    "room01",
    other,
    "Terminei a migração, você pode revisar?",
  );
  if (!("id" in r) || typeof r.id !== "number") throw Error(JSON.stringify(r));
  await settle();
  expect(f.refs()).toEqual([]); // its "você" is its own human
  expect(f.refs(other)).toEqual([]); // and no @mention: no number for its human either
});

test("your Claude's question with buttons stays an a<id> in the Inbox, not a second m<id>", async () => {
  const f = fixture();
  quiet(f);
  const r = await f.book.agentPost(
    "room01",
    voce,
    "❓ Seu Claude pergunta: qual cor?",
    "main",
    [],
    "",
    false,
    false,
    undefined,
    { options: ["azul", "verde"], multi: false },
  );
  if (!("id" in r) || typeof r.id !== "number") throw Error(JSON.stringify(r));
  await settle();
  // The question is the action (a, in "Pra fazer"); the conversation is unread for you once (umain), not a second m.
  expect(f.refs().sort()).toEqual([`a${r.id}`, "umain"]);
});

test("a person's @mention still makes a number for whoever is not looking, cleared on read", async () => {
  const f = fixture();
  f.wait("m40"); // the router's wait for the mention, after the message
  expect(messageWaits(f.refs())).toBe(1);
  await f.book.markRead([other], 40); // the author's read point moves, not yours
  expect(f.refs()).toEqual(["m40"]);
  await f.book.markRead([voce], 40);
  expect(f.refs()).toEqual([]);
});

test("the Home Inbox's look at an item (peek) is not being here: what arrives stays a number for you", async () => {
  const f = fixture();
  quiet(f);
  const tab = { readyState: WebSocket.OPEN, tags: [other] },
    look = { readyState: WebSocket.OPEN, tags: [voce, "peek"] };
  const ctx = (f.book as unknown as { ctx: Record<string, unknown> }).ctx;
  ctx.getWebSockets = () => [tab, look];
  ctx.getTags = (ws: { tags: string[] }) => ws.tags;
  expect(f.book.online()).toEqual([other]);
  handles(f);
  // Your own Claude mentions you while you only look at the thread from the Inbox: it is still unread for you.
  const r = await f.book.agentPost("room01", voce, "@voce feito, dá uma olhada?");
  if (!("id" in r) || typeof r.id !== "number") throw Error(JSON.stringify(r));
  await settle();
  expect(f.refs()).toEqual(["umain"]);
});

test("answering from the Home Inbox reads your post but keeps the room's other asks (PO #5569)", async () => {
  const f = fixture();
  for (const ref of ["m5", "m6", "m7"]) f.wait(ref);
  // You are not in the room (you answer from the Inbox's look at it): your read point moves, the asks stay.
  f.book.online = () => [];
  await f.book.readOnPost(voce, true, 8);
  expect(f.refs()).toEqual(["m5", "m6", "m7"]);
  // With the room open, posting reads it as before.
  f.book.online = () => [voce];
  await f.book.readOnPost(voce, true, 8);
  expect(f.refs()).toEqual([]);
});

test("your reply in your thread clears its ready-to-close; an agent's post there does not (Gimenes)", async () => {
  const f = fixture();
  quiet(f);
  const db = (f.book as unknown as { env: { DB: ReturnType<typeof d1> } }).env
    .DB;
  const close = (text: string) =>
    db
      .prepare(
        `INSERT OR REPLACE INTO waits (book_id, ref, email, thread, topic, author, text, ts) VALUES ('room01', 'eT1', ?, 'T1', 'x', '', ?, 1)`,
      )
      .bind(voce, text)
      .run();
  await close("review|2/2");
  f.book.addMessage("T1", voce, "Entregue.", { kind: "agent" });
  await settle();
  expect(f.refs()).toEqual(["eT1"]);
  f.book.addMessage("T1", voce, "Valeu, vou olhar.");
  await settle();
  expect(f.refs()).toEqual([]);
  expect(f.poked).toContain(voce);
  await close("doing|1/2"); // an open thread that is not ready stays in "Suas threads"
  f.book.addMessage("T1", voce, "E aí?");
  await settle();
  expect(f.refs()).toEqual(["eT1"]);
});

test("your reaction in your thread clears its ready-to-close; an agent's reaction does not (Gimenes)", async () => {
  const f = fixture();
  quiet(f);
  const db = (f.book as unknown as { env: { DB: ReturnType<typeof d1> } }).env
    .DB;
  await db
    .prepare(
      `INSERT INTO waits (book_id, ref, email, thread, topic, author, text, ts) VALUES ('room01', 'eT1', ?, 'T1', 'x', '', 'review|2/2', 1)`,
    )
    .bind(voce)
    .run();
  const m = f.book.addMessage("T1", other, "Entregue.", { kind: "agent" });
  await settle();
  f.book.agentReact("room01", voce, m.id, "👍");
  await settle();
  expect(f.refs()).toEqual(["eT1"]);
  await f.book.reactedHere(voce, m.id);
  expect(f.refs()).toEqual([]);
  expect(f.poked).toContain(voce);
});

test("an ask's orange goes by the purple mention's rule: your reaction, or your line after it in its thread (Gimenes)", async () => {
  const f = fixture();
  quiet(f);
  // Reading does not clear them here: the room is not open for anyone, only acting on them does.
  f.book.online = () => [];
  const db = (f.book as unknown as { env: { DB: ReturnType<typeof d1> } }).env
    .DB;
  const ask = async (thread: string, text: string) => {
    const m = f.book.addMessage(thread, other, text, { kind: "agent" });
    await db
      .prepare(
        `INSERT INTO waits (book_id, ref, email, thread, topic, author, text, ts) VALUES ('room01', ?, ?, ?, '', ?, ?, 1)`,
      )
      .bind(`m${m.id}`, voce, thread, other, text)
      .run();
    return m.id;
  };
  const inMain = await ask("main", "@voce posso publicar?");
  const inThread = await ask("T1", "@voce qual cor?");
  const reacted = await ask("T2", "@voce aprova o texto?");
  await settle();
  const asks = [inMain, inThread, reacted];
  // The server's waits follow the app's rule (web/features/chat/model.ts answeredByReader, the same steps in
  // scripts/chat.test.ts): what is left waits on you.
  const same = (left: number[]) =>
    expect(f.refs().filter((ref) => ref.startsWith("m"))).toEqual(
      left.map((id) => `m${id}`).sort(),
    );
  same(asks);
  // Your agent's line is not you answering.
  f.book.addMessage("main", voce, "Vou ver com ele.", { kind: "agent" });
  await settle();
  same(asks);
  // Your line in a thread answers that thread's ask, not main's.
  f.book.addMessage("T1", voce, "Azul.");
  await settle();
  same([inMain, reacted]);
  // Your line in main answers main's.
  f.book.addMessage("main", voce, "Pode publicar.");
  await settle();
  same([reacted]);
  // Your agent's reaction is not yours; yours is (the room's react command).
  f.book.react(reacted, `${voce}#agent`, "👍");
  same([reacted]);
  f.book.react(reacted, voce, "👍");
  await f.book.reactedHere(voce, reacted);
  same([]);
});
