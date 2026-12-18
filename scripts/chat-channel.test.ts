// The chat channel (src/chatChannel.ts): one private, receive-only room per person. Who has it, who gets in, every
// write refused, and the one way to send. D1 is a bun:sqlite stand-in and the Book is the actual one, as in
// scripts/smart-inbox.test.ts and scripts/idempotent-send.test.ts.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { Hono } from "hono";
import { RoomCommandSchema } from "../shared/commands";
import type { Env } from "../src/index";
import { ORG_DOMAINS_SCHEMA } from "../src/orgDomains";
import type { MeResult } from "../shared/schemas";
import {
  chatChannelRow,
  dmEntries,
  inboxDms,
  isConversationRoom,
} from "../web/features/home/model";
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
const { channelFileRoute, channelSendRoute, channelWrite, chatChannelRoom } =
  await import("../src/chatChannel");
const { inviteMember, isMember, joinRoom, storeFile } =
  await import("../src/rooms");
const { roomAccess } = await import("../src/access");
const { mirrorChannel, MIRROR_FIRST } = await import("../src/smartInbox");
const { mountAppDocumentFiles } = await import("../src/appDocumentFile");
const { hookOps } = await import("../src/hooks");
const { botOps } = await import("../src/channelBot");
const {
  CHANNEL_COMMANDS,
  CHANNEL_REFUSED,
  closedRoom,
  isChatChannelId,
  isChatNotice,
  isDmId,
  isSmartInboxId,
} = await import("../shared/dm");

const OWNER = "ana@deco.test",
  OTHER = "bia@deco.test",
  TOKEN = "admin-token",
  KEY = "retro-2026-ana";

function cursor(rows: Record<string, unknown>[]) {
  return {
    toArray: () => rows,
    one: () => {
      if (!rows[0]) throw Error("no row");
      return rows[0];
    },
    rowsWritten: 0,
    [Symbol.iterator]: () => rows[Symbol.iterator](),
  };
}
function world() {
  const d1 = new Database(":memory:");
  for (const q of [
    ORG_DOMAINS_SCHEMA,
    `CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, handle TEXT)`,
    `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT, folder TEXT, summary TEXT, owner TEXT, created_at INTEGER, updated_at INTEGER,
       icon INTEGER, dm TEXT, grp INTEGER, org TEXT, org_by TEXT, org_at INTEGER, deleted_at INTEGER)`,
    `CREATE TABLE members (book_id TEXT, email TEXT, archived_at INTEGER, PRIMARY KEY (book_id, email))`,
    `CREATE TABLE invites (book_id TEXT, email TEXT, inviter TEXT, created_at INTEGER, declined_at INTEGER, PRIMARY KEY (book_id, email))`,
    `CREATE TABLE access_requests (book_id TEXT, email TEXT, ts INTEGER, denied INTEGER DEFAULT 0, PRIMARY KEY (book_id, email))`,
    `CREATE TABLE waits (book_id TEXT, ref TEXT, email TEXT, thread TEXT, topic TEXT, author TEXT, text TEXT, ts INTEGER, last_id INTEGER, PRIMARY KEY (book_id, ref, email))`,
  ])
    d1.run(q);
  d1.run(`INSERT INTO users (email, name) VALUES (?, 'Ana'), (?, 'Bia')`, [
    OWNER,
    OTHER,
  ]);
  // The tables that these tests do not read (events, reads…) answer nothing.
  const prepare = (sql: string) => {
    let args: unknown[] = [];
    const ask = <T>(run: () => T, none: T): T => {
      try {
        return run();
      } catch (e) {
        if (/no such (table|column)/.test(String(e))) return none;
        throw e;
      }
    };
    const st = {
      bind: (...v: unknown[]) => ((args = v), st),
      first: async () =>
        ask(() => d1.query(sql).get(...(args as never[])) ?? null, null),
      all: async () => ({
        results: ask(() => d1.query(sql).all(...(args as never[])), []),
      }),
      run: async () => ({
        meta: {
          changes: ask(
            () => d1.query(sql).run(...(args as never[])).changes,
            0,
          ),
        },
      }),
    };
    return st;
  };
  const pushed: { to: string[]; title: string }[] = [],
    stored: string[] = [],
    books = new Map<string, InstanceType<typeof Book>>();
  const env = {
    SESSION_SECRET: "test",
    MCP_AUTH_TOKEN: TOKEN,
    DB: {
      prepare,
      batch: async (sts: { run(): Promise<unknown> }[]) =>
        Promise.all(sts.map((st) => st.run())),
    },
    UPLOAD_LIMIT: { limit: async () => ({ success: true }) },
    FILES: { put: async (key: string) => void stored.push(key) },
    PEOPLE: {
      idFromName: (id: string) => id,
      get: () => ({ fetch: async () => new Response("ok") }),
    },
    BOOK: { idFromName: (id: string) => id, get: (id: string) => stubOf(id) },
  } as unknown as Env;
  // As the Worker's stub: fetch takes a URL and its init.
  const stubOf = (id: string) => {
    const book = bookOf(id);
    const call = book.fetch.bind(book);
    return new Proxy(book, {
      get: (target, key) =>
        key === "fetch"
          ? (url: string, init?: RequestInit) => call(new Request(url, init))
          : typeof (target as any)[key] === "function"
            ? (target as any)[key].bind(target)
            : (target as any)[key],
    });
  };
  function bookOf(id: string) {
    const kept = books.get(id);
    if (kept) return kept;
    const db = new Database(":memory:");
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
    const ctx = {
      storage: { sql, getAlarm: async () => null, setAlarm: async () => {} },
      waitUntil: (p: unknown) => void Promise.resolve(p).catch(() => {}),
      getWebSockets: () => [],
      getTags: () => [],
      blockConcurrencyWhile: (fn: () => unknown) => fn(),
    };
    const book = new Book(
      ctx as unknown as ConstructorParameters<typeof Book>[0],
      env as ConstructorParameters<typeof Book>[1],
    );
    book.notify = async (to, title) =>
      void pushed.push({
        to,
        title: typeof title === "string" ? title : title(false),
      });
    books.set(id, book);
    return book;
  }
  const app = new Hono<{ Bindings: Env }>();
  app.post("/files", channelFileRoute).post("/send", channelSendRoute);
  const ctx = {
    waitUntil: (p: Promise<unknown>) => void p.catch(() => {}),
    passThroughOnException: () => {},
    props: {},
  };
  const post = async (
    path: string,
    body: BodyInit,
    headers: Record<string, string> = {},
    token: string | null = TOKEN,
  ) => {
    const r = await app.request(
      path,
      {
        method: "POST",
        body,
        headers: {
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...headers,
        },
      },
      env,
      ctx,
    );
    return { status: r.status, json: (await r.json()) as any };
  };
  const send = (over: object = {}, token: string | null = TOKEN) =>
    post(
      "/send",
      JSON.stringify({ email: OWNER, key: KEY, text: "Oi, Ana", ...over }),
      { "content-type": "application/json" },
      token,
    );
  const count = (table: string) =>
    (d1.query(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;
  return { d1, env, bookOf, post, send, count, pushed, stored };
}
const lines = (book: InstanceType<typeof Book>) =>
  book.ctx.storage.sql
    .exec(`SELECT author, kind, text, files FROM messages`)
    .toArray();

test("a person with no account gets nothing and no room", async () => {
  const w = world();
  expect((await w.send({ email: "nobody@deco.test" })).status).toBe(403);
  expect(w.count("books")).toBe(0);
  expect(w.count("members")).toBe(0);
});

test("only the admin token sends or puts a file", async () => {
  const w = world();
  for (const token of [null, "wrong", "admin-tokem"]) {
    expect((await w.send({}, token)).status).toBe(401);
    const file = await w.post(
      `/files?email=${OWNER}&name=a.mp3&key=${KEY}`,
      "x",
      { "content-type": "audio/mpeg" },
      token,
    );
    expect(file.status).toBe(401);
  }
  expect(w.count("books")).toBe(0);
});

test("a send makes the room, posts as chat, unread with one push titled chat", async () => {
  const w = world();
  const sent = await w.send();
  expect(sent.status).toBe(200);
  const room = sent.json.room_id as string;
  expect(isChatChannelId(room)).toBe(true);
  expect(isDmId(room) || isSmartInboxId(room)).toBe(false);
  expect(lines(w.bookOf(room))).toMatchObject([
    { author: "ai", kind: null, text: "Oi, Ana" },
  ]);
  expect(w.d1.query(`SELECT email, ref, author FROM waits`).all()).toEqual([
    { email: OWNER, ref: "umain", author: "ai" },
  ]);
  expect(w.pushed).toEqual([{ to: [OWNER], title: "chat" }]);
});

test("a retry sends once; the same key with another text is refused", async () => {
  const w = world();
  const [a, b] = await Promise.all([w.send(), w.send()]);
  const c = await w.send();
  expect(new Set([a, b, c].map((r) => r.json.message_id)).size).toBe(1);
  expect(c.json.repeat).toBe(true);
  expect((await w.send({ text: "outra" })).status).toBe(409);
  expect(lines(w.bookOf(a.json.room_id))).toHaveLength(1);
  expect(w.pushed).toHaveLength(1);
  expect(w.count("books")).toBe(1);
});

test("an archived channel gets the message with no push", async () => {
  const w = world();
  await w.send();
  w.d1.run(`UPDATE members SET archived_at = 1`);
  w.d1.run(`DELETE FROM waits`);
  expect((await w.send({ key: "second-message", text: "dois" })).status).toBe(
    200,
  );
  expect(w.pushed).toHaveLength(1);
});

test("a file goes in with no message, once per key, then a message carries it", async () => {
  const w = world();
  const put = () =>
    w.post(`/files?email=${OWNER}&name=musica.mp3&key=song-0001`, "mp3", {
      "content-type": "audio/mpeg",
    });
  const first = await put();
  expect(first.json.error).toBeUndefined();
  expect(first.json.file_id).toMatch(/^[0-9a-f]{16}$/);
  expect((await put()).json).toMatchObject({
    file_id: first.json.file_id,
    repeat: true,
  });
  expect(w.stored).toEqual([`${first.json.room_id}/${first.json.file_id}`]);
  const book = w.bookOf(first.json.room_id);
  expect(lines(book)).toHaveLength(0);
  expect((await w.send({ files: ["0000000000000000"] })).status).toBe(409);
  expect((await w.send({ files: [first.json.file_id] })).status).toBe(200);
  expect(String(lines(book)[0]!.files)).toContain(first.json.file_id);
  const doc = await w.post(
    `/files?email=${OWNER}&name=agents/a.md&key=note-0001`,
    "x",
    { "content-type": "text/markdown" },
  );
  expect(doc.status).toBe(400);
});

test("nobody but the owner gets in or reads", async () => {
  const w = world();
  const room = await chatChannelRoom(w.env, OWNER);
  expect(await chatChannelRoom(w.env, OWNER)).toBe(room);
  expect(await isMember(w.env.DB, room, OWNER)).toBe(true);
  expect(closedRoom(room)).toBeTruthy();
  await joinRoom(w.env, room, OTHER);
  await inviteMember(
    w.env,
    { waitUntil: () => {} } as unknown as ExecutionContext,
    "https://chat.test",
    OWNER,
    room,
    OTHER,
  );
  // Even a stray member row gives nothing.
  w.d1.run(`INSERT INTO members (book_id, email) VALUES (?, ?)`, [room, OTHER]);
  expect(await isMember(w.env.DB, room, OTHER)).toBe(false);
  expect(w.count("invites")).toBe(0);
  expect((await roomAccess(w.env.DB, room, OTHER)).state).toBe("missing");
  expect((await roomAccess(w.env.DB, room, null)).state).toBe("missing");
  expect((await roomAccess(w.env.DB, room, OWNER)).state).toBe("member");
});

test("every room command but the reads and reactions is refused", async () => {
  const w = world();
  const { json } = await w.send();
  const book = w.bookOf(json.room_id);
  const all = RoomCommandSchema._zod.def.options.map(
    (option) => (option as any)._zod.def.shape.t._zod.def.values[0] as string,
  );
  expect(all.length).toBeGreaterThan(40);
  for (const name of CHANNEL_COMMANDS) expect(all).toContain(name);
  for (const t of all.filter((name) => !CHANNEL_COMMANDS.has(name)))
    expect(
      await book.httpCommand(json.room_id, OWNER, { t, id: 1 } as never),
    ).toEqual({ ok: false, error: CHANNEL_REFUSED });
  expect(
    await book.httpCommand(json.room_id, OWNER, {
      t: "react",
      id: json.message_id,
      emoji: "🎉",
    }),
  ).toMatchObject({ ok: true });
  expect(lines(book)).toHaveLength(1);
});

test("no other server path writes: posts, agents, uploads, calls, webhooks, bots", async () => {
  const w = world();
  const { json } = await w.send();
  const room = json.room_id as string,
    book = w.bookOf(room);
  expect(await book.humanPost(room, OWNER, "oi")).toMatchObject({ ok: false });
  expect(() => book.addMessage("main", OWNER, "oi")).toThrow(CHANNEL_REFUSED);
  expect(() => book.addMessage("main", OWNER, "oi", { kind: "agent" })).toThrow(
    CHANNEL_REFUSED,
  );
  await expect(
    storeFile(
      w.env,
      room,
      OWNER,
      "text/plain",
      new TextEncoder().encode("x").buffer as ArrayBuffer,
      "a.txt",
    ),
  ).rejects.toThrow(CHANNEL_REFUSED);
  const file = await book.fetch(
    new Request(`https://book/file?book=${room}`, {
      method: "POST",
      body: "{}",
    }),
  );
  expect(file.status).toBe(403);
  const call = await book.fetch(
    new Request(`https://book/ws?book=${room}&call=1`, {
      headers: { "x-email": OWNER },
    }),
  );
  expect(call.status).toBe(403);
  expect(
    await hookOps(w.env, OWNER, "https://chat.test").create(
      room,
      "main",
      "Deploy",
    ),
  ).toMatchObject({ status: 400 });
  expect(
    await botOps(w.env, OWNER).install(room, { name: "Bot" }),
  ).toMatchObject({ status: 400 });
  expect(lines(book)).toHaveLength(1);
});

test("HTTP: every changing route of the room is closed but the owner's own lists", () => {
  const room = "ch" + "0".repeat(20);
  const at = (action: string, method = "POST", id = room) =>
    channelWrite(method, `/api/books/${id}${action && `/${action}`}`);
  for (const open of ["read", "archive", "favorite", "tint"])
    expect(at(open)).toBe(false);
  for (const shut of [
    "post",
    "files",
    "icon",
    "room-agents",
    "claude",
    "delivery",
    "connections",
    "sandboxes",
    "bots",
    "org",
    "leave",
    "call/tracks",
    "threads/main/hooks",
    "read/more",
    "a-new-route",
  ])
    expect(at(shut)).toBe(true);
  expect(at("", "DELETE")).toBe(true);
  expect(at("files/abc", "GET")).toBe(false);
  // Opening an HTML file or room app: the viewer's read-only POST (src/appDocumentFile.ts). Nothing past it.
  expect(at("files/abc")).toBe(false);
  for (const shut of ["files/abc/more", "files/abc/"])
    expect(at(shut)).toBe(true);
  for (const verb of ["PUT", "PATCH", "DELETE"])
    expect(at("files/abc", verb)).toBe(true);
  expect(at("post", "POST", "0123456789ab")).toBe(false);
  expect(at("post", "POST", "dm" + "0".repeat(20))).toBe(false);
  expect(channelWrite("GET", `/yjs/${room}`)).toBe(true);
  expect(channelWrite("GET", `/yjs/${room}~abc`)).toBe(true);
  expect(channelWrite("GET", "/yjs/0123456789ab")).toBe(false);
});

test("the app lists it as a conversation with chat", () => {
  const id = "ch" + "0".repeat(20);
  const me = {
    email: OWNER,
    name: "Ana",
    dm: "dm" + "0".repeat(20),
    friends: [],
    people: [],
    requests: [],
    books: [
      { id, dm: 1, members: `${OWNER},ai`, peer_name: "chat", last_by: "ai" },
    ],
  } as unknown as MeResult;
  expect(dmEntries(me)?.talked).toMatchObject([
    { email: "ai", name: "chat", self: false },
  ]);
  expect(isConversationRoom(me, id)).toBe(true);
  // The pilot pins chat. It stays in the original DM list for all other accounts.
  expect(inboxDms(me).map(({ room }) => room.id)).toEqual([id]);
  expect(inboxDms({ ...me, flags: { inbox_official_chat: true } })).toEqual([]);
  expect(chatChannelRow(me)?.id).toBe(id);
});

test("only the recipient opens the channel's files, also by a direct link", async () => {
  const w = world();
  const put = await w.post(
    `/files?email=${OWNER}&name=musica.mp3&key=song-0002`,
    "mp3",
    { "content-type": "audio/mpeg" },
  );
  const room = put.json.room_id as string;
  // GET /api/books/<room>/files/<fid> (src/index.ts) serves a file only to a member, and the link page asks for access
  // only of a room that has a door: the channel has none.
  expect(
    channelWrite("GET", `/api/books/${room}/files/${put.json.file_id}`),
  ).toBe(false);
  expect(await isMember(w.env.DB, room, OWNER)).toBe(true);
  for (const who of [OTHER, "", "ai"])
    expect(await isMember(w.env.DB, room, who)).toBe(false);
  expect((await roomAccess(w.env.DB, room, OTHER)).state).toBe("missing");
  // A stray member row (another code path, an old bug) still opens nothing.
  w.d1.run(`INSERT INTO members (book_id, email) VALUES (?, ?)`, [room, OTHER]);
  expect(await isMember(w.env.DB, room, OTHER)).toBe(false);
  // The Book's own file door also refuses a write there.
  const write = await w.bookOf(room).fetch(
    new Request(`https://book/file?book=${room}`, {
      method: "POST",
      body: "{}",
    }),
  );
  expect(write.status).toBe(403);
});

test("the recipient opens an app sent to the channel; nobody else does", async () => {
  const w = world();
  const put = await w.post(
    `/files?email=${OWNER}&name=musica.mp3&key=song-0003`,
    "mp3",
    { "content-type": "audio/mpeg" },
  );
  const room = put.json.room_id as string;
  const fid = put.json.file_id as string;
  // The R2 object the viewer reads: an app's HTML.
  const env = {
    ...w.env,
    FILES: {
      get: async (key: string) =>
        key === `${room}/${fid}`
          ? {
              text: async () => "<!doctype html><p>Retro 2026</p>",
              httpMetadata: { contentType: "text/html" },
              customMetadata: { name: "apps/retro-2026.html" },
            }
          : null,
    },
  } as unknown as Env;
  // The Worker's session middleware (src/index.ts): who is asking, then the channel's write guard.
  const app = new Hono<{ Bindings: Env; Variables: { email: string } }>();
  let who = OWNER;
  app.use("*", async (c, next) => {
    c.set("email", who);
    if (channelWrite(c.req.method, new URL(c.req.url).pathname))
      return c.json({ error: CHANNEL_REFUSED }, 403);
    await next();
  });
  mountAppDocumentFiles(
    app as unknown as Parameters<typeof mountAppDocumentFiles>[0],
  );
  const open = (email: string) => {
    who = email;
    return app.request(
      `https://chat.test/api/books/${room}/files/${fid}`,
      {
        method: "POST",
        body: `nonce=${"a".repeat(64)}`,
        headers: {
          origin: "https://chat.test",
          "content-type": "application/x-www-form-urlencoded",
        },
      },
      env,
    );
  };
  const mine = await open(OWNER);
  expect(mine.status).toBe(200);
  expect(await mine.text()).toContain("Retro 2026");
  for (const other of [OTHER, "ai"]) {
    const r = await open(other);
    expect(r.status).toBe(403);
    expect(await r.text()).not.toContain("Retro 2026");
  }
  // A stray member row still opens nothing.
  w.d1.run(`INSERT INTO members (book_id, email) VALUES (?, ?)`, [room, OTHER]);
  expect((await open(OTHER)).status).toBe(403);
});

test("the Inbox is one conversation, chat: the channel's notices are copied into the smart Inbox once, quietly", async () => {
  const w = world();
  const pilot = "pamela@deco.cx";
  w.d1.run("INSERT INTO users (email) VALUES (?)", [pilot]);
  for (let i = 1; i <= 4; i++)
    expect(
      (
        await w.send({
          email: pilot,
          key: `news-000${i}`,
          text: `Novidade ${i}`,
        })
      ).status,
    ).toBe(200);
  // No smart Inbox yet: nothing to copy, and no room is made for it.
  expect(await mirrorChannel(w.env, pilot)).toBe(0);
  expect(w.count("books")).toBe(1);
  const si = "si" + "a".repeat(20);
  w.d1.run(
    `INSERT INTO books (id, title, summary, owner, created_at, updated_at) VALUES (?, 'Inbox inteligente', '', ?, 0, 0)`,
    [si, pilot],
  );
  w.d1.run(`INSERT INTO members (book_id, email) VALUES (?, ?)`, [si, pilot]);
  // The first open copies the newest few, oldest first.
  expect(await mirrorChannel(w.env, pilot, si, false)).toBe(MIRROR_FIRST);
  const copied = () =>
    w
      .bookOf(si)
      .ctx.storage.sql.exec(
        `SELECT author, text, client_id, quiet_line, card FROM messages ORDER BY id`,
      )
      .toArray() as {
      author: string;
      text: string;
      client_id: string;
      quiet_line: number | null;
      card: string | null;
    }[];
  expect(copied().map((m) => m.text)).toEqual([
    "Novidade 2",
    "Novidade 3",
    "Novidade 4",
  ]);
  expect(copied().every((m) => isChatNotice(m) && m.quiet_line === 1)).toBe(
    true,
  );
  // A new send is copied by the send itself; two opens at once copy nothing twice.
  expect(
    (
      await w.send({
        email: pilot,
        key: "news-0005",
        text: "O Inbox agora mora no chat",
      })
    ).status,
  ).toBe(200);
  await Promise.all([
    mirrorChannel(w.env, pilot),
    mirrorChannel(w.env, pilot, si),
  ]);
  expect(copied().map((m) => m.text)).toEqual([
    "Novidade 2",
    "Novidade 3",
    "Novidade 4",
    "O Inbox agora mora no chat",
  ]);
  expect(await mirrorChannel(w.env, pilot, si)).toBe(0);
  // A notice with files: its copy links to it in the channel (the files stay there).
  const file = await w.post(
    `/files?email=${pilot}&name=nota.png&key=pic-00001`,
    "png",
    {
      "content-type": "image/png",
    },
  );
  const sent = await w.send({
    email: pilot,
    key: "news-0006",
    text: "Veja a imagem",
    files: [file.json.file_id],
  });
  expect(sent.status).toBe(200);
  await mirrorChannel(w.env, pilot, si);
  const last = copied().at(-1)!;
  expect(last.text).toBe("Veja a imagem");
  expect(last.card).toContain(
    `/b/${sent.json.room_id}#m${sent.json.message_id}`,
  );
  // Nobody wakes and nothing is pushed for a copy: the channel's own push is the one.
  expect(w.pushed.every((p) => p.title === "chat")).toBe(true);
});

test("an incremental mirror drains a backlog in order without skipping notices", async () => {
  const w = world();
  const pilot = "pamela@deco.cx";
  w.d1.run("INSERT INTO users (email) VALUES (?)", [pilot]);
  const inbox = "si" + "b".repeat(20);
  w.d1.run(
    "INSERT INTO books (id, title, owner, created_at, updated_at) VALUES (?, 'Inbox inteligente', ?, 0, 0)",
    [inbox, pilot],
  );
  w.d1.run("INSERT INTO members (book_id, email) VALUES (?, ?)", [
    inbox,
    pilot,
  ]);
  const channel = await chatChannelRoom(w.env, pilot);
  const source = w.bookOf(channel);
  const send = (i: number) =>
    source.channelSend(channel, pilot, `backlog-${i}`, `Notice ${i}`, []);
  expect((await send(0)).ok).toBe(true);
  expect(await mirrorChannel(w.env, pilot, inbox, false)).toBe(1);

  for (let i = 1; i <= 23; i++) expect((await send(i)).ok).toBe(true);
  expect(await mirrorChannel(w.env, pilot, inbox, false)).toBe(20);
  expect(await mirrorChannel(w.env, pilot, inbox, false)).toBe(3);
  expect(await mirrorChannel(w.env, pilot, inbox, false)).toBe(0);
  const copied = w
    .bookOf(inbox)
    .sql.exec<{ text: string }>("SELECT text FROM messages ORDER BY id")
    .toArray();
  expect(copied.map((message) => message.text)).toEqual(
    Array.from({ length: 24 }, (_, i) => `Notice ${i}`),
  );
});

test("only pilot notices mirror and the old channel still receives for every account", async () => {
  const w = world();
  for (const [i, email] of [
    "gimenes@deco.cx",
    "pamela@deco.cx",
    OTHER,
  ].entries()) {
    const pilot = email !== OTHER;
    w.d1.run("INSERT OR IGNORE INTO users (email) VALUES (?)", [email]);
    const inbox = "si" + String(i).repeat(20);
    w.d1.run(
      "INSERT INTO books (id, title, owner, created_at, updated_at) VALUES (?, 'Inbox inteligente', ?, 0, 0)",
      [inbox, email],
    );
    w.d1.run("INSERT INTO members (book_id, email) VALUES (?, ?)", [
      inbox,
      email,
    ]);
    const notice = await w.send({ email, key: `pilot-news-${i}` });
    expect(notice.status).toBe(200);
    await mirrorChannel(w.env, email, inbox);
    expect(lines(w.bookOf(notice.json.room_id))).toHaveLength(1);
    const book = w.bookOf(inbox);
    expect(lines(book)).toHaveLength(pilot ? 1 : 0);
    expect(await book.briefKeep(inbox, email, "room/discussion", 100)).toBe(
      pilot,
    );
    if (pilot) {
      expect(await book.briefKeep(inbox, email, "room/discussion", 80)).toBe(
        true,
      );
      expect(
        book.sql
          .exec<{ v: string }>(
            "SELECT v FROM meta WHERE k = 'inbox_brief_keep'",
          )
          .one().v,
      ).toBe(JSON.stringify({ "room/discussion": 100 }));
    }
  }
  const pamelaInbox = "si" + "1".repeat(20);
  expect(await mirrorChannel(w.env, "gimenes@deco.cx", pamelaInbox)).toBe(0);
});
