// What a channel bot reads of its room (src/botRead.ts): the routes of src/channelBot.ts over a real Book. Only after a
// member let it, only the room's open lines, and never an email.
//   bun test scripts/bot-read.test.ts
import { Database } from "bun:sqlite";
import { beforeEach, describe, expect, mock, test } from "bun:test";
import { Hono } from "hono";
import { channelBotEmail } from "../shared/channelBot";
import type { BotReadResult, InstalledBot } from "../shared/schemas";

mock.module("cloudflare:workers", () => ({
  // One module for every file of a `bun test` run: the room tests need its ctx.
  DurableObject: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
  WorkerEntrypoint: class {},
  WorkflowEntrypoint: class {},
  env: {},
}));
const { Book } = await import("../src/book");
const { botMembersRoute, botMessagesRoute, botOps } =
  await import("../src/channelBot");
const { AGENT_ENTITY_ALTERS } = await import("../src/agentEntity");
const { ROOM_AGENTS_SCHEMA } = await import("../src/roomAgents");
const { HANDLES_TABLE } = await import("../src/handles");

const ANA = "ana@acme.test",
  BIA = "bia@shop.test",
  CAIO = "caio@acme.test";
const UID = "0123456789abcdef0123456789";
const ROOM = "aaaaaaaaaaaa",
  PRIVATE = "bbbbbbbbbbbb";

function d1(db: Database) {
  const statement = (sql: string, args: unknown[] = []) => ({
    bind: (...values: unknown[]) => statement(sql, values),
    first: async () => db.query(sql).get(...(args as never[])) ?? null,
    all: async () => ({ results: db.query(sql).all(...(args as never[])) }),
    run: async () => ({
      meta: { changes: db.query(sql).run(...(args as never[])).changes },
    }),
  });
  return {
    prepare: (sql: string) => statement(sql),
    batch: (all: { run(): Promise<unknown> }[]) =>
      Promise.all(all.map((s) => s.run())),
  };
}

/** The Worker's bindings, with one Book for every room. */
function world() {
  const d1db = new Database(":memory:"),
    lines = new Database(":memory:");
  for (const q of [
    `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT, deleted_at INTEGER, private INTEGER)`,
    `CREATE TABLE members (book_id TEXT, email TEXT)`,
    `CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, handle TEXT, uid TEXT)`,
    `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, model TEXT, created_at INTEGER, seen_at INTEGER, machine_id TEXT, listening_at INTEGER, listen_room TEXT, role TEXT)`,
    ...AGENT_ENTITY_ALTERS,
    ...ROOM_AGENTS_SCHEMA,
    HANDLES_TABLE,
    `CREATE TABLE events (name TEXT, path TEXT, visitor TEXT, country TEXT, user TEXT, dims TEXT, ts INTEGER)`,
  ])
    d1db.run(q);
  d1db.run(
    `INSERT INTO books VALUES (?, 'Launch', NULL, NULL), (?, 'People', NULL, 1)`,
    [ROOM, PRIVATE],
  );
  for (const [email, name, handle, uid] of [
    [ANA, "Ana Souza", "ana", UID],
    [BIA, BIA, "bia", null],
    [CAIO, null, null, null],
  ] as const) {
    d1db.run(`INSERT INTO members VALUES (?, ?)`, [ROOM, email]);
    d1db.run(`INSERT INTO users VALUES (?, ?, ?, ?)`, [
      email,
      name,
      handle,
      uid,
    ]);
  }
  const sql = {
    exec(query: string, ...args: (string | number | null)[]) {
      const reads = args.length || /^\s*(SELECT|PRAGMA)/i.test(query);
      const rows = reads ? lines.query(query).all(...args) : [];
      if (!reads) lines.run(query);
      return { toArray: () => rows, one: () => rows[0] };
    },
  };
  const kv = new Map<string, string>();
  const limit = { limit: async () => ({ success: true }) };
  const env = {
    DB: d1(d1db),
    OAUTH_KV: {
      get: async (k: string) => kv.get(k) ?? null,
      put: async (k: string, v: string) => void kv.set(k, v),
      delete: async (k: string) => void kv.delete(k),
    },
    FILES: { delete: async () => {} },
    AGENT_LIMIT: limit,
    SESSION_SECRET: "test",
    BOOK: { idFromName: (id: string) => id, get: () => book },
  };
  const book = new Book(
    { storage: { sql } } as never,
    env as never,
  ) as InstanceType<typeof Book>;
  const app = new Hono()
    .get("/bot/:id/rooms/:room/messages", botMessagesRoute as never)
    .get("/bot/:id/rooms/:room/members", botMembersRoute as never);
  return { d1db, lines, bots: botOps(env as never, ANA), app, env };
}

describe("a channel bot reads its room", () => {
  let w: ReturnType<typeof world>;
  let bot: InstalledBot;
  const install = async (room = ROOM, reads?: boolean) =>
    w.bots.install(room, {
      name: "Helper",
      url: "https://bot.example.com/deco",
      ...(reads ? { reads } : {}),
    });
  const get = async (path: string, token = bot.token) => {
    const r = await w.app.request(
      `/bot/${bot.id}/rooms/${path}`,
      { headers: { authorization: `Bearer ${token}` } },
      w.env,
      { waitUntil: () => {}, passThroughOnException: () => {}, props: {} },
    );
    return { status: r.status, body: await r.json() };
  };
  const read = async (query = "") => {
    const { status, body } = await get(`${ROOM}/messages${query}`);
    expect(status).toBe(200);
    return body as BotReadResult;
  };
  const say = (
    id: number,
    author: string,
    more: Record<string, string | number> = {},
  ) => {
    const row = { id, thread: "main", author, text: `line ${id}`, ts: id };
    const all: Record<string, string | number> = { ...row, ...more };
    w.lines.run(
      `INSERT INTO messages (${Object.keys(all).join(", ")}) VALUES (${Object.keys(
        all,
      )
        .map(() => "?")
        .join(", ")})`,
      Object.values(all),
    );
  };

  beforeEach(async () => {
    w = world();
    bot = (await install()) as InstalledBot;
  });

  test("only after a member let it, which the room's list shows, until it leaves the room", async () => {
    say(1, ANA);
    const shown = async () => (await w.bots.list(ROOM)).bots[0]?.reads;
    expect((await get(`${ROOM}/messages`)).status).toBe(403);
    expect(await shown()).toBeUndefined();

    expect(await w.bots.allowRead(ROOM, bot.id)).toMatchObject({ reads: true });
    expect(await shown()).toBe(true);
    expect(await read()).toEqual({
      room: { id: ROOM, title: "Launch" },
      messages: [
        {
          id: 1,
          thread: "main",
          ts: 1,
          text: "line 1",
          reply_to: null,
          edited: null,
          from: { kind: "person", id: UID, name: "Ana Souza" },
          files: [],
        },
      ],
      more: false,
    });

    const what = { book: ROOM, bot: bot.id };
    expect(
      w.d1db
        .query(`SELECT name, user, dims FROM events WHERE name LIKE '%read%'`)
        .values(),
    ).toEqual([
      ["channel_bot_read_allowed", ANA, JSON.stringify(what)],
      ["channel_bot_read", null, JSON.stringify({ ...what, n: 1 })],
    ]);

    expect((await get(`${ROOM}/messages`, "another-token")).status).toBe(404);
    expect((await get(`${PRIVATE}/messages`)).status).toBe(404);
    // It is the room's, not of the person who let it.
    w.d1db.run(`DELETE FROM members WHERE email = ?`, [ANA]);
    expect((await read()).messages).toHaveLength(1);
    await w.bots.uninstall(ROOM, bot.id);
    expect((await get(`${ROOM}/messages`)).status).toBe(404);
  });

  test("a new token of a bot that reads goes only to who created it or has its token", async () => {
    const bia = botOps(w.env as never, BIA);
    const theirs = (await bia.rotateToken(ROOM, bot.id)) as InstalledBot;
    expect(theirs.token).toBeString();
    await w.bots.allowRead(ROOM, bot.id);
    expect(await bia.rotateToken(ROOM, bot.id)).toMatchObject({ status: 403 });
    expect(await bia.rotateToken(ROOM, bot.id, theirs.token)).toHaveProperty(
      "token",
    );
    expect(await w.bots.rotateToken(ROOM, bot.id)).toHaveProperty("token");
  });

  test("an install can ask for it, but never in a private room", async () => {
    await w.bots.uninstall(ROOM, bot.id);
    expect(await install(PRIVATE, true)).toMatchObject({ status: 403 });
    expect((await w.bots.list(PRIVATE)).bots).toEqual([]);
    bot = (await install(ROOM, true)) as InstalledBot;
    expect(bot.reads).toBe(true);
    expect((await read()).messages).toEqual([]);

    // A bot that a private room has gets what is sent to it there, and nothing more.
    const { id: bot_id, token } = bot;
    await w.bots.install(PRIVATE, { name: "Helper", bot_id, token });
    expect((await get(`${PRIVATE}/messages`)).status).toBe(403);
    expect(await w.bots.allowRead(PRIVATE, bot_id)).toMatchObject({
      status: 403,
    });
  });

  test("the open lines of people and agents, with who said them and no email", async () => {
    await w.bots.allowRead(ROOM, bot.id);
    const agent = { kind: "agent", agent_name: "claude", agent_id: "a_1" };
    say(1, ANA, {
      text: `[@old](https://chat.decocms.com/u/${UID}) see this`,
      reply_to: 9,
    });
    say(2, BIA, { edited: 5 });
    say(3, CAIO);
    say(4, ANA, { ...agent, agent_kind: "claude", tag: "done" });
    say(5, channelBotEmail(bot.id), {
      ...agent,
      agent_name: "helper",
      agent_kind: "channel",
    });
    say(6, "hook-1@webhook.invalid", {
      ...agent,
      agent_name: "CI",
      agent_kind: "webhook",
    });
    say(7, "ai");
    // Not a bot's to read.
    say(8, ANA, { ...agent, private_to: ANA });
    say(9, ANA, { for_who: BIA });
    say(10, ANA, { deleted: 11 });
    say(11, ANA, { kind: "transcript" });
    say(12, "ai", { tag: "presence" });
    w.lines.run(
      `INSERT INTO epics (id, title, from_msg, killed) VALUES ('gone', 'x', 1, 1)`,
    );
    say(13, ANA, { thread: "gone" });

    const { messages } = await read();
    expect(messages.map((m) => [m.id, m.from])).toEqual([
      [7, { kind: "agent", id: null, name: "vibe" }],
      [6, { kind: "bot", id: "a_1", name: "CI" }],
      [5, { kind: "bot", id: bot.id, name: "helper" }],
      [4, { kind: "agent", id: "a_1", name: "claude" }],
      [3, { kind: "person", id: null, name: "member" }],
      [2, { kind: "person", id: null, name: "@bia" }],
      [1, { kind: "person", id: UID, name: "Ana Souza" }],
    ]);
    expect(messages.at(-1)).toMatchObject({
      text: "@ana see this",
      reply_to: 9,
    });
    expect(messages.at(-2)?.edited).toBe(5);
    expect(JSON.stringify(messages)).not.toMatch(/\S@\S+\.\S/);
  });

  test("a page back at a time, of the room or of one thread", async () => {
    await w.bots.allowRead(ROOM, bot.id);
    for (let id = 1; id <= 5; id++)
      say(id, ANA, { thread: id % 2 ? "main" : "e1" });
    const page = async (query: string) => {
      const { messages, more } = await read(query);
      return [messages.map((m) => m.id), more];
    };
    expect(await page("?limit=2")).toEqual([[5, 4], true]);
    expect(await page("?limit=3&before=4")).toEqual([[3, 2, 1], false]);
    expect(await page("?thread=e1")).toEqual([[4, 2], false]);
    expect(await page("?thread=main&limit=1&before=5")).toEqual([[3], true]);
    for (const query of [
      "?limit=101",
      "?limit=0",
      "?limit=1.5",
      "?before=x",
      "?before=0.5",
      "?thread=a/b",
    ])
      expect((await get(`${ROOM}/messages${query}`)).status).toBe(400);
    w.env.AGENT_LIMIT.limit = async () => ({ success: false });
    expect((await get(`${ROOM}/messages`)).status).toBe(429);
  });

  test("whether a line's author is at a domain, only for a line it reads", async () => {
    const ask = (line: string, domains = "acme.test") =>
      get(`${ROOM}/members?domains=${domains}&author_of=${line}`);
    say(1, ANA);
    say(2, BIA);
    say(3, ANA, { kind: "agent" });
    say(4, channelBotEmail(bot.id), { kind: "agent" });
    say(5, ANA, { private_to: ANA });
    expect((await ask("1")).status).toBe(403);

    await w.bots.allowRead(ROOM, bot.id);
    const match = async (line: string, domains?: string) =>
      (await ask(line, domains)).body;
    expect(await match("1")).toEqual({ author_match: true });
    expect(await match("1", "me.test")).toEqual({ author_match: false });
    expect(await match("2")).toEqual({ author_match: false });
    expect(await match("2", "acme.test,shop.test")).toEqual({
      author_match: true,
    });
    expect(await match("3")).toEqual({ author_match: true });
    expect(await match("4", "channel.invalid")).toEqual({
      author_match: false,
    });
    for (const line of ["5", "99", "x", ""])
      expect((await ask(line)).status).toBe(404);
    expect((await get(`${ROOM}/members?domains=acme.test`)).body).toEqual({
      all_match: false,
    });
  });
});
