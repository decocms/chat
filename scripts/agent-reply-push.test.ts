// Android Auto, stage 0 (server). Your own Claude's reply is pushed to you (kind message), with the fields the Android
// app's conversation view and the car read: room and thread titles, author, author kind, time, the text to read aloud,
// DM or not. A burst of replies is not dropped: inside the 20 s window they go to the app silent, without a new chime.
// A thread is read on its own (POST /read with a thread), and a message dictated in the car (via "car") tells the
// agents so. The actual Book over in-memory SQLite; D1 is a second bun:sqlite database; FCM is a fake fetch.
import { Database } from "bun:sqlite";
import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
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
const { forgetFcmToken, GOOGLE_TOKEN_URL } = await import("../src/fcm");
const voce = "voce@example.com",
  other = "other@example.com";

const keys = (await crypto.subtle.generateKey(
  {
    name: "RSASSA-PKCS1-v1_5",
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: "SHA-256",
  },
  true,
  ["sign", "verify"],
)) as CryptoKeyPair;
const der = Buffer.from(
  (await crypto.subtle.exportKey("pkcs8", keys.privateKey)) as ArrayBuffer,
);
const FCM_SERVICE_ACCOUNT = JSON.stringify({
  project_id: "deco-chat-test",
  client_email: "fcm@deco-chat-test.iam.gserviceaccount.com",
  private_key: `-----BEGIN PRIVATE KEY-----\n${der.toString("base64")}\n-----END PRIVATE KEY-----\n`,
});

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

// What FCM received: the data of each message, in order.
let sent: Record<string, string>[] = [];
let fetchSpy: ReturnType<typeof spyOn>;
beforeEach(() => {
  sent = [];
  forgetFcmToken();
  fetchSpy = spyOn(globalThis, "fetch").mockImplementation((async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ) => {
    if (String(input) === GOOGLE_TOKEN_URL)
      return Response.json({ access_token: "ya29.test", expires_in: 3600 });
    sent.push(JSON.parse(String(init?.body)).message.data);
    return Response.json({ name: "projects/deco-chat-test/messages/1" });
  }) as typeof fetch);
});
afterEach(() => fetchSpy.mockRestore());

function fixture(bookId = "room01") {
  const room = new Database(":memory:"),
    db = new Database(":memory:");
  db.exec(`CREATE TABLE waits (book_id TEXT, ref TEXT, email TEXT, thread TEXT, topic TEXT, author TEXT, text TEXT, ts INTEGER, about TEXT, PRIMARY KEY (book_id, ref, email));
    CREATE TABLE human_reads (email TEXT, book_id TEXT, last_id INTEGER, PRIMARY KEY (email, book_id));
    CREATE TABLE digest_items (email TEXT, book_id TEXT, msg_id INTEGER, thread TEXT, author TEXT, text TEXT, ts INTEGER, PRIMARY KEY (email, book_id, msg_id));
    CREATE TABLE events (name TEXT, path TEXT, visitor TEXT, country TEXT, user TEXT, dims TEXT, ts INTEGER);
    CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT);
    CREATE TABLE members (email TEXT, book_id TEXT);
    CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, handle TEXT, lang TEXT);
    CREATE TABLE fcm_tokens (token TEXT PRIMARY KEY, email TEXT, platform TEXT, created_at INTEGER);`);
  db.query(`INSERT INTO books (id, title) VALUES (?, 'Produto')`).run(bookId);
  for (const [email, name, lang] of [
    [voce, "Você Silva", "pt"],
    [other, "Ana Souza", "en"],
  ]) {
    db.query(`INSERT INTO members (email, book_id) VALUES (?, ?)`).run(
      email,
      bookId,
    );
    db.query(
      `INSERT INTO users (email, name, handle, lang) VALUES (?, ?, ?, ?)`,
    ).run(email, name, email.split("@")[0]!, lang);
    db.query(
      `INSERT INTO fcm_tokens (token, email, platform, created_at) VALUES (?, ?, 'android', 1)`,
    ).run(`tok-${email}`, email);
  }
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
  // What each person's Person DO was told (src/person.ts poke): "alert" is the chime, "me" a refresh.
  const poked: { email: string; t: string }[] = [];
  const pending: Promise<unknown>[] = [];
  const ctx = {
    storage: { sql, getAlarm: async () => null, setAlarm: async () => {} },
    waitUntil: (p: unknown) =>
      void pending.push(Promise.resolve(p).catch(() => {})),
    getWebSockets: () => [],
    getTags: () => [],
    blockConcurrencyWhile: (fn: () => unknown) => fn(),
  };
  const book = new Book(
    ctx as unknown as ConstructorParameters<typeof Book>[0],
    {
      DB: d1(db),
      FCM_SERVICE_ACCOUNT,
      PEOPLE: {
        idFromName: (email: string) => email,
        get: (email: string) => ({
          fetch: async (_url: string, init?: { body?: string }) => {
            const body: unknown = JSON.parse(init?.body ?? "{}");
            for (const e of Array.isArray(body) ? body : [body])
              poked.push({ email, t: (e as { t: string }).t });
            return new Response("ok");
          },
        }),
      },
    } as unknown as ConstructorParameters<typeof Book>[1],
  );
  book.set("book_id", bookId);
  book.wakeAt = async () => {};
  book.markBusy = async () => {};
  // Everything the room started in the background (waitUntil), also what that started.
  const settle = async () => {
    for (let i = 0; i < 20; i++) {
      const now = pending.splice(0);
      if (!now.length && i > 2) return;
      await Promise.all(now);
      await new Promise((r) => setTimeout(r, 5));
    }
  };
  const chimes = (email = voce) =>
    poked.filter((p) => p.email === email && p.t === "alert").length;
  return { book, db, settle, poked, chimes };
}

const reply = async (
  f: ReturnType<typeof fixture>,
  text: string,
  thread = "main",
) => {
  const r = await f.book.agentPost(
    "room01",
    voce,
    text,
    thread,
    [],
    "claude-opus",
    false,
    false,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    "claude-2",
  );
  if (!("id" in r) || typeof r.id !== "number") throw Error(JSON.stringify(r));
  await f.settle();
  return r.id;
};

test("your Claude's reply is pushed to you, with what the car reads", async () => {
  const f = fixture();
  const id = await reply(
    f,
    "## Pronto\n\nO **PR** está no [GitHub](https://github.com/decocms/chat/pull/1).\n\n```sh\nbun run check\n```",
  );
  const ts = (
    f.book.messages("main").find((m) => m.id === id)?.ts ?? 0
  ).toString();
  expect(sent).toEqual([
    {
      title: "Agente · Produto",
      body: "## Pronto O **PR** está no [GitHub](https://github.com/decocms/chat/pull/1). ```sh bun run check ```",
      url: `/b/room01#m${id}`,
      tag: "vb-room01",
      book: "room01",
      thread: "main",
      msg: String(id),
      kind: "message",
      ts,
      speech: "Pronto. O PR está no GitHub. (código).",
      room_title: "Produto",
      thread_title: "",
      author: `${voce}#claude-2`,
      author_name: "claude-2",
      author_kind: "agent",
      dm: "0",
    },
  ]);
  expect(f.chimes()).toBe(1);
  expect(f.chimes(other)).toBe(0); // only its own human
});

test("a burst of replies is not dropped: inside 20 s they go to the app silent, with one chime", async () => {
  const f = fixture();
  const ids = [
    await reply(f, "Vou olhar."),
    await reply(f, "Achei o erro."),
    await reply(f, "Pronto: corrigido."),
  ];
  expect(sent.map((d) => [d.msg, d.silent ?? "0", d.speech])).toEqual([
    [String(ids[0]), "0", "Vou olhar."],
    [String(ids[1]), "1", "Achei o erro."],
    [String(ids[2]), "1", "Pronto: corrigido."],
  ]);
  expect(f.chimes()).toBe(1);
});

test("no push while you have the room open, or for a reply you already read", async () => {
  const f = fixture();
  f.book.online = () => [voce];
  await reply(f, "Feito.");
  expect(sent).toEqual([]);
  expect(f.chimes()).toBe(0);
  const g = fixture();
  await g.book.markRead([voce], 999);
  await reply(g, "Feito.");
  expect(sent).toEqual([]);
});

test("a reply in a thread carries the thread's title, and your Claude's question is an agent_wait", async () => {
  const f = fixture();
  f.book.epics = () =>
    [{ id: "e1", title: "Android Auto" }] as ReturnType<typeof f.book.epics>;
  f.book.knownThread = (t: string) => t === "main" || t === "e1";
  await reply(f, "Feito no thread.", "e1");
  expect([sent[0]?.thread, sent[0]?.thread_title, sent[0]?.url]).toEqual([
    "e1",
    "Android Auto",
    expect.stringContaining("?t=e1#m"),
  ]);
  await f.book.askWait(voce, 77, "e1", "❓ Seu Claude pergunta: **qual** cor?");
  await f.settle();
  // The question is inside the 20 s window of the reply: not a conversation message, so not sent again.
  expect(sent).toHaveLength(1);
  const g = fixture();
  await g.book.askWait(
    voce,
    77,
    "main",
    "❓ Seu Claude pergunta: **qual** cor?",
  );
  await g.settle();
  expect(sent.at(-1)).toMatchObject({
    kind: "agent_wait",
    author: `${voce}#agent`,
    author_kind: "agent",
    author_name: "Agente",
    speech: "qual cor?",
  });
});

test("a person's line in a DM is a message: dm 1, the room is the other person, in their language", async () => {
  const dm = "dm0123456789abcdef0123";
  const f = fixture(dm);
  await f.book.notify(
    [other],
    (en) => (en ? "Você Silva" : "Você Silva"),
    "oi **Ana**",
    5,
    "main",
    {
      kind: "message",
      ...(await f.book.pushAuthor({ author: voce })),
      text: "oi **Ana**\n```\nx\n```",
      ts: 1234,
    },
  );
  expect(sent).toEqual([
    {
      title: "Você Silva",
      body: "oi **Ana**",
      url: `/b/${dm}#m5`,
      tag: `vb-${dm}`,
      book: dm,
      thread: "main",
      msg: "5",
      kind: "message",
      ts: "1234",
      speech: "oi Ana. (code).",
      room_title: "Você Silva",
      thread_title: "",
      author: voce,
      author_name: "Você Silva",
      author_kind: "human",
      dm: "1",
    },
  ]);
});

test("reading one thread moves only that thread's read point, never past its newest message", () => {
  const f = fixture();
  f.book.epics = () =>
    [{ id: "e1", title: "Android Auto" }] as ReturnType<typeof f.book.epics>;
  const a = f.book.addMessage("e1", other, "um").id;
  const b = f.book.addMessage("e1", other, "dois").id;
  const c = f.book.addMessage("main", other, "três").id;
  expect(f.book.unreadThreads(voce, "")).toEqual([]); // first seen now: nothing is new yet
  const d = f.book.addMessage("e1", other, "quatro").id;
  const e = f.book.addMessage("main", other, "cinco").id;
  expect(f.book.unreadThreads(voce, "").sort()).toEqual(["e1", "main"]);
  expect(f.book.readThreadUpTo("room01", voce, "e1", b)).toBe(b);
  expect(f.book.unreadThreads(voce, "").sort()).toEqual(["e1", "main"]); // d is after b
  expect(f.book.readThreadUpTo("room01", voce, "e1")).toBe(d);
  expect(f.book.unreadThreads(voce, "")).toEqual(["main"]); // main is still unread
  expect(f.book.readThreadUpTo("room01", voce, "main", e + 100)).toBe(e); // never past the newest
  expect(f.book.unreadThreads(voce, "")).toEqual([]);
  expect(f.book.readThreadUpTo("room01", voce, "nope")).toBeNull();
  expect([a, c].every(Number.isInteger)).toBe(true);
});

test("a message dictated in the car tells your agent so; others do not", async () => {
  const f = fixture();
  const car = await f.book.humanPost(
    "room01",
    voce,
    "Qual o status do PR?",
    "main",
    false,
    {
      clientId: "c1",
      origin: "car",
    },
  );
  const typed = await f.book.humanPost(
    "room01",
    voce,
    "E o deploy?",
    "main",
    false,
    { clientId: "c2" },
  );
  if (!car.ok || !typed.ok) throw Error(JSON.stringify([car, typed]));
  await f.settle();
  const read = await f.book.agentRead("room01", 0, voce, { agents: [] });
  const byId = new Map(read.messages.map((m) => [m.id, m]));
  expect(byId.get(car.id)).toMatchObject({
    via: "car",
    via_note: expect.stringContaining("reply short"),
  });
  expect(byId.get(typed.id)?.via).toBeUndefined();
  // The room's own message events do not carry it.
  expect(
    f.book.messages("main").find((m) => m.id === car.id),
  ).not.toHaveProperty("origin");
});
