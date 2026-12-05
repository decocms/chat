// Android Auto, stage 0 (server). Your own Claude's reply is pushed to you (kind message), with the fields the Android
// app's conversation view and the car read: room and thread titles, author, author kind, time, the text to read aloud,
// DM or not. Only devices that said they draw a conversation get it (fcm_tokens.caps); no web push and no chime, so the
// other clients behave as before. One alert for each turn (the first reply since you wrote in the thread, and each done
// post); the rest goes silent, only to devices with caps "silent". Replies never use notify's 20 s window. A thread is
// read on its own (POST /read with a thread), and a message dictated in the car (via "car") tells the agents so. The
// actual Book over in-memory SQLite; D1 is a second bun:sqlite database; FCM is a fake fetch.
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

function d1(db: Database, queries: string[] = []) {
  const prepare = (query: string) => {
    queries.push(query);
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

// What FCM received: the data of each message, in order, with the device it went to.
let sent: (Record<string, string> & { to: string })[] = [];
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
    const message = JSON.parse(String(init?.body)).message;
    sent.push({ ...message.data, to: message.token });
    return Response.json({ name: "projects/deco-chat-test/messages/1" });
  }) as typeof fetch);
});
// The last fixture's background work (waitUntil) ends before FCM's fake goes, or it would reach the next test.
let drain: () => Promise<void> = async () => {};
afterEach(async () => {
  await drain();
  fetchSpy.mockRestore();
});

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
    CREATE TABLE fcm_tokens (token TEXT PRIMARY KEY, email TEXT, platform TEXT, created_at INTEGER, caps TEXT);
    CREATE TABLE push_subs (endpoint TEXT PRIMARY KEY, email TEXT, p256dh TEXT, auth TEXT, ua TEXT, created_at INTEGER);`);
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
    ).run(`old-${email}`, email);
  }
  // Your two newer devices: one draws conversations, one also honors silent. The "old-" ones are today's app.
  db.query(
    `INSERT INTO fcm_tokens (token, email, platform, created_at, caps) VALUES ('conv', ?, 'android', 2, 'conversation'), ('both', ?, 'android', 3, 'conversation,silent')`,
  ).run(voce, voce);
  const queries: string[] = [];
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
      DB: d1(db, queries),
      FCM_SERVICE_ACCOUNT,
      // Web push is on: a push to it reads push_subs (empty here), which `webPushes` counts.
      VAPID_PUBLIC_KEY: "public",
      VAPID_PRIVATE_KEY: "private",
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
  drain = settle;
  const chimes = (email = voce) =>
    poked.filter((p) => p.email === email && p.t === "alert").length;
  const webPushes = () => queries.filter((q) => q.includes("push_subs")).length;
  return { book, db, settle, poked, chimes, webPushes };
}

const reply = async (
  f: ReturnType<typeof fixture>,
  text: string,
  thread = "main",
  done = false,
) => {
  const r = await f.book.agentPost(
    "room01",
    voce,
    text,
    thread,
    [],
    "claude-opus",
    done,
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
/** One line per push: [device, msg, silent]. */
const lines = () => sent.map((d) => [d.to, d.msg, d.silent ?? "0"]);

test("your Claude's reply goes only to your devices that draw a conversation, with what the car reads", async () => {
  const f = fixture();
  const id = await reply(
    f,
    "## Pronto\n\nO **PR** está no [GitHub](https://github.com/decocms/chat/pull/1).\n\n```sh\nbun run check\n```",
  );
  const ts = (
    f.book.messages("main").find((m) => m.id === id)?.ts ?? 0
  ).toString();
  expect(lines()).toEqual([
    ["both", String(id), "0"],
    ["conv", String(id), "0"],
  ]);
  const { to: _to, ...data } = sent[0]!;
  expect(data).toEqual({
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
  });
  // Today's app, web push and the open apps' chime: exactly as before (nothing).
  expect(f.chimes()).toBe(0);
  expect(f.webPushes()).toBe(0);
});

test("one alert for each turn: the first reply and each done post alert, the rest goes silent", async () => {
  const f = fixture();
  const a = await reply(f, "Vou olhar.");
  const b = await reply(f, "Achei o erro.");
  const c = await reply(f, "Pronto: corrigido.", "main", true);
  const d = await reply(f, "Mais uma coisa.");
  // You write in the thread: a new turn.
  f.book.addMessage("main", voce, "Valeu, e o deploy?");
  const e = await reply(f, "Deploy feito.");
  expect(lines()).toEqual([
    ["both", String(a), "0"],
    ["conv", String(a), "0"],
    ["both", String(b), "1"], // silent: only the device that honors it
    ["both", String(c), "0"], // done
    ["conv", String(c), "0"],
    ["both", String(d), "1"],
    ["both", String(e), "0"],
    ["conv", String(e), "0"],
  ]);
  expect(f.chimes()).toBe(0);
});

test("the turn is per thread", async () => {
  const f = fixture();
  f.book.epics = () =>
    [{ id: "e1", title: "Android Auto" }] as ReturnType<typeof f.book.epics>;
  f.book.knownThread = (t: string) => t === "main" || t === "e1";
  const a = await reply(f, "Na main.");
  const b = await reply(f, "No thread.", "e1");
  expect(lines()).toEqual([
    ["both", String(a), "0"],
    ["conv", String(a), "0"],
    ["both", String(b), "0"],
    ["conv", String(b), "0"],
  ]);
  expect([sent[2]?.thread_title, sent[2]?.url]).toEqual([
    "Android Auto",
    expect.stringContaining("?t=e1#m"),
  ]);
});

test("no push while you have the room open, or for a reply you already read", async () => {
  const f = fixture();
  f.book.online = () => [voce];
  await reply(f, "Feito.");
  expect(sent).toEqual([]);
  const g = fixture();
  await g.book.markRead([voce], 999);
  await reply(g, "Feito.");
  expect(sent).toEqual([]);
});

test("a reply never uses up the 20 s window: your Claude's question and a mention right after still alert", async () => {
  const f = fixture();
  await reply(f, "Vou olhar.");
  sent = [];
  await f.book.askWait(
    voce,
    77,
    "main",
    "❓ Seu Claude pergunta: **qual** cor?",
  );
  await f.settle();
  // agent_wait goes to every device of yours, as before, with the chime and web push.
  expect(sent.map((d) => d.to).sort()).toEqual(["both", "conv", `old-${voce}`]);
  expect(sent[0]).toMatchObject({
    kind: "agent_wait",
    author: `${voce}#agent`,
    author_kind: "agent",
    author_name: "Agente",
    speech: "qual cor?",
  });
  expect("silent" in sent[0]!).toBe(false);
  expect(f.chimes()).toBe(1);
  expect(f.webPushes()).toBe(1);
  // That one did use the window: a mention 1 s later is dropped, as before.
  sent = [];
  await f.book.notify([voce], "Ana", "@voce oi", 5, "main", {
    kind: "mention",
    author: other,
    authorKind: "human",
  });
  expect(sent).toEqual([]);
});

test("a person's line in a DM is a message: dm 1, the room is the other person, in their language", async () => {
  const dm = "dm0123456789abcdef0123";
  const f = fixture(dm);
  await f.book.notify([other], "Você Silva", "oi **Ana**", 5, "main", {
    kind: "message",
    ...(await f.book.pushAuthor({ author: voce })),
    text: "oi **Ana**\n```\nx\n```",
    ts: 1234,
  });
  expect(sent).toEqual([
    {
      to: `old-${other}`,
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

test("reading one thread moves only that thread's read point, never past its newest message, and drops its mention mails", async () => {
  const f = fixture();
  f.book.epics = () =>
    [{ id: "e1", title: "Android Auto" }] as ReturnType<typeof f.book.epics>;
  f.book.addMessage("e1", other, "um");
  expect(f.book.unreadThreads(voce, "")).toEqual([]); // first seen now: tracked, nothing new yet
  const b = f.book.addMessage("e1", other, "@voce dois").id;
  const d = f.book.addMessage("e1", other, "quatro").id;
  const e = f.book.addMessage("main", other, "@voce cinco").id;
  const room = (
    f.book as unknown as {
      ctx: {
        storage: {
          sql: {
            exec: (q: string, ...p: unknown[]) => { toArray: () => unknown[] };
          };
        };
      };
    }
  ).ctx.storage.sql;
  for (const id of [b, e])
    room.exec(
      `INSERT OR IGNORE INTO mail_q (email, msg_id, due) VALUES (?, ?, 1)`,
      voce,
      id,
    );
  const mails = () =>
    (
      room
        .exec(`SELECT msg_id FROM mail_q WHERE email = ? ORDER BY msg_id`, voce)
        .toArray() as { msg_id: number }[]
    ).map((r) => r.msg_id);
  const roomRead = () =>
    f.db.query(`SELECT last_id FROM human_reads WHERE email = ?`).get(voce) as {
      last_id: number;
    } | null;
  expect(f.book.unreadThreads(voce, "").sort()).toEqual(["e1", "main"]);
  expect(await f.book.readThreadUpTo("room01", voce, "e1", b)).toEqual({
    read: b,
    room: false,
  });
  expect(mails()).toEqual([e]); // e1's mention mail up to b is not sent; main's still is
  expect(f.book.unreadThreads(voce, "").sort()).toEqual(["e1", "main"]); // d is after b
  expect(await f.book.readThreadUpTo("room01", voce, "e1")).toEqual({
    read: d,
    room: false,
  });
  expect(f.book.unreadThreads(voce, "")).toEqual(["main"]);
  expect(roomRead()).toBeNull(); // main is still unread: the room's read point stays
  // The last unread thread: the whole room is read for every client.
  expect(await f.book.readThreadUpTo("room01", voce, "main", e + 100)).toEqual({
    read: e,
    room: true,
  });
  expect(f.book.unreadThreads(voce, "")).toEqual([]);
  expect(roomRead()).toEqual({ last_id: e });
  expect(mails()).toEqual([]);
  expect(await f.book.readThreadUpTo("room01", voce, "nope")).toBeNull();
  // Someone whose threads were never tracked: the room is not marked read for them.
  expect(await f.book.readThreadUpTo("room01", other, "main")).toEqual({
    read: e,
    room: false,
  });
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

// Voice mode, stage 0 (server). A message said in the app's voice mode (via "voice") tells the agents the reply will be
// read aloud; the agent's `speech` is kept on its message, sent in the room's message event and the pages, and read
// aloud in the push instead of the mechanical cut; a device with caps "voice" hears (silently) when the work starts.
const speak = async (
  f: ReturnType<typeof fixture>,
  text: string,
  speech: string | undefined,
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
    undefined,
    false,
    false,
    speech,
  );
  await f.settle();
  return r;
};

test("a message said in voice mode tells your agent the reply will be read aloud and asks for speech", async () => {
  const f = fixture();
  const said = await f.book.humanPost(
    "room01",
    voce,
    "Qual o status do PR?",
    "main",
    false,
    { clientId: "v1", origin: "voice" },
  );
  const car = await f.book.humanPost(
    "room01",
    voce,
    "E o deploy?",
    "main",
    false,
    { clientId: "v2", origin: "car" },
  );
  if (!said.ok || !car.ok) throw Error(JSON.stringify([said, car]));
  await f.settle();
  const read = await f.book.agentRead("room01", 0, voce, { agents: [] });
  const byId = new Map(read.messages.map((m) => [m.id, m]));
  expect(byId.get(said.id)).toMatchObject({
    via: "voice",
    via_note: expect.stringContaining(
      "The reply will be read aloud; include `speech`",
    ),
  });
  expect(byId.get(car.id)).toMatchObject({
    via: "car",
    via_note: expect.stringContaining(
      "The reply will be read aloud; include `speech`",
    ),
  });
  expect(
    f.book.messages("main").find((m) => m.id === said.id),
  ).not.toHaveProperty("origin");
});

test("your agent's speech is kept on its message, in the room's event and pages, and read aloud in the push", async () => {
  const f = fixture();
  const events: unknown[] = [];
  const broadcast = f.book.broadcast.bind(f.book);
  f.book.broadcast = (e, except) => {
    events.push(e);
    broadcast(e, except);
  };
  const r = await speak(
    f,
    "## Pronto\n\nO PR está em https://github.com/decocms/chat/pull/1 e o CI passou.\n\n```sh\nbun run check\n```",
    "**Pronto.** O PR passou no CI e espera revisão.",
  );
  if (!("id" in r) || typeof r.id !== "number") throw Error(JSON.stringify(r));
  // Kept plain: the marks that slipped in went.
  const speech = "Pronto. O PR passou no CI e espera revisão.";
  expect(f.book.messages("main").find((m) => m.id === r.id)?.speech).toBe(
    speech,
  );
  expect(events).toContainEqual({
    t: "msg",
    m: expect.objectContaining({ id: r.id, speech }),
  });
  // The push reads it instead of the cut of the text.
  expect(sent.map((d) => [d.to, d.speech])).toEqual([
    ["both", speech],
    ["conv", speech],
  ]);
  // A post without it: no field on the message, and the push has the mechanical cut as before.
  sent = [];
  const plain = await speak(f, "Mais uma coisa: **feito**.", "  ");
  if (!("id" in plain) || typeof plain.id !== "number")
    throw Error(JSON.stringify(plain));
  const page = f.book.messages("main").find((m) => m.id === plain.id);
  expect(page?.speech).toBeUndefined();
  expect(JSON.stringify(page)).not.toContain("speech");
  expect(sent[0]?.speech).toBe("Mais uma coisa: feito.");
});

test("a speech that is too long is cut at a sentence end, and a secret in it blocks the post", async () => {
  const f = fixture();
  const r = await speak(
    f,
    "Resumo longo.",
    "Primeira parte do resumo falado. ".repeat(20),
  );
  if (!("id" in r) || typeof r.id !== "number") throw Error(JSON.stringify(r));
  const speech = f.book.messages("main").find((m) => m.id === r.id)?.speech;
  expect(speech!.length).toBeLessThanOrEqual(300);
  expect(speech!.endsWith("falado.")).toBe(true);
  const secret = await speak(
    f,
    "Feito.",
    "A chave é ghp_0123456789abcdefghijklmnopqrstuvwxyzAB.",
  );
  expect(secret).toMatchObject({
    ok: false,
    error: expect.stringContaining("looks like a secret"),
  });
});

test("your agent starting on what you said in voice mode sends a silent working push, only to devices with caps voice", async () => {
  const f = fixture();
  f.db
    .query(
      `INSERT INTO fcm_tokens (token, email, platform, created_at, caps) VALUES ('talk', ?, 'android', 4, 'conversation,silent,voice')`,
    )
    .run(voce);
  const said = await f.book.humanPost(
    "room01",
    voce,
    "Roda os testes",
    "main",
    false,
    { clientId: "v3", origin: "voice" },
  );
  const typed = await f.book.humanPost(
    "room01",
    voce,
    "E o lint?",
    "main",
    false,
    { clientId: "v4" },
  );
  if (!said.ok || !typed.ok) throw Error(JSON.stringify([said, typed]));
  await f.settle();
  sent = [];
  // The ack opens the request's work thread (Book.workThread): the push points there.
  f.book.workThread = () => "w1";
  const self = { name: "claude-2", kind: "claude" };
  const ack = (id: number, status = "doing") =>
    f.book.agentAck("room01", "agent-1", voce, "Claude", id, status, "", self);
  expect(ack(said.id)).toMatchObject({ ok: true, thread: "w1" });
  await f.settle();
  expect(sent).toEqual([
    expect.objectContaining({
      to: "talk",
      kind: "working",
      silent: "1",
      msg: String(said.id),
      thread: "w1",
      author: `${voce}#claude-2`,
      author_kind: "agent",
      body: "claude-2 está fazendo isso",
    }),
  ]);
  // The same doing again, a typed message, or another status: nothing.
  sent = [];
  ack(said.id);
  ack(typed.id);
  ack(said.id, "done");
  await f.settle();
  expect(sent).toEqual([]);
});
