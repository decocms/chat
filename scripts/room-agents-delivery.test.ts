// Delivery by address (msg 7268, PR 3): no Primary. A message of a person goes to the agents of its address
// (src/router-rule.ts address): the @name, else the agent it replies to, else the thread's owner, else all the
// person's live agents. This runs the actual Book (the room's DO) over in-memory SQLite, with D1 as a second
// bun:sqlite database: the room finds the reply's agent and the thread's owner, uses the address the router stored,
// and listen (roleWake) and read_room (agentRead) wake and mark only the agents in it.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { ROOM_AGENTS_SCHEMA, seatsOf } from "../src/roomAgents";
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

const ME = "me@test.local",
  OTHER = "other@test.local",
  ROOM = "room01";
const MAC = `m_${"a".repeat(32)}`;

function d1(db: Database) {
  const prepare = (query: string) => {
    const bound = (...params: (string | number | null)[]) => ({
      run: async () => ({ meta: { changes: db.query(query).run(...params).changes } }),
      first: async () => db.query(query).get(...params) ?? null,
      all: async () => ({ results: db.query(query).all(...params) }),
    });
    return { bind: bound, ...bound() };
  };
  return { prepare, batch: async (sts: { run: () => Promise<unknown> }[]) => Promise.all(sts.map((s) => s.run())) };
}

function fixture() {
  const room = new Database(":memory:"),
    db = new Database(":memory:");
  for (const q of [
    `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, role TEXT, machine_id TEXT, persona_id TEXT, listening_at INTEGER, listen_room TEXT, seen_at INTEGER)`,
    `CREATE TABLE machine_rooms (machine_id TEXT, book_id TEXT, on_ INTEGER, PRIMARY KEY (machine_id, book_id))`,
    `CREATE TABLE agent_rooms (agent TEXT, book_id TEXT, delivery INTEGER, name TEXT, PRIMARY KEY (agent, book_id))`,
    `CREATE TABLE agent_personas (id TEXT PRIMARY KEY, email TEXT, name TEXT, machine_id TEXT, kind TEXT, main INTEGER, created_at INTEGER)`,
    `CREATE TABLE persona_rooms (persona_id TEXT, book_id TEXT, on_ INTEGER, PRIMARY KEY (persona_id, book_id))`,
    `CREATE TABLE sandboxes (email TEXT, book_id TEXT, name TEXT)`,
    `CREATE TABLE router_log (book_id TEXT, msg_id INTEGER, email TEXT, arm TEXT, decision TEXT, why TEXT, source TEXT, reply_id INTEGER, ms INTEGER, cost REAL, text TEXT, ts INTEGER, to_ids TEXT, to_names TEXT, to_by TEXT, PRIMARY KEY (book_id, msg_id, email))`,
    ...ROOM_AGENTS_SCHEMA,
  ])
    db.run(q);
  db.run(`INSERT INTO machine_rooms VALUES (?, ?, 1)`, [MAC, ROOM]);
  const sql = {
    exec(query: string, ...params: (string | number | null)[]) {
      const text = query.trim();
      if (!params.length && /;\s*\S/.test(text)) {
        room.exec(text);
        return { toArray: () => [], one: () => ({}), rowsWritten: 0, [Symbol.iterator]: () => [][Symbol.iterator]() };
      }
      const statement = room.query(text);
      const rows = statement.columnNames.length ? (statement.all(...params) as Record<string, unknown>[]) : (statement.run(...params), []);
      return { toArray: () => rows, one: () => rows[0], rowsWritten: 0, [Symbol.iterator]: () => rows[Symbol.iterator]() };
    },
  };
  const ctx = {
    storage: { sql, getAlarm: async () => null, setAlarm: async () => {} },
    waitUntil: (p: unknown) => void Promise.resolve(p).catch(() => {}),
    getWebSockets: () => [],
    getTags: () => [],
    blockConcurrencyWhile: (fn: () => unknown) => fn(),
  };
  const env = { DB: d1(db) } as unknown as ConstructorParameters<typeof Book>[1];
  const book = new Book(ctx as unknown as ConstructorParameters<typeof Book>[0], env);
  // Another test file in the same run may have mocked DurableObject with a class that keeps no env.
  Object.assign(book, { env, ctx });
  book.set("book_id", ROOM);
  const now = Date.now();
  /** One agent of ME in the room, with its seat: online = it called just now. */
  const seat = (name: string, { online = true, on = true } = {}) => {
    const agent = `s_${name}`;
    db.run(`INSERT INTO agents (id, email, client, machine_id, seen_at) VALUES (?, ?, 'claude-code', ?, ?)`, [agent, ME, on ? MAC : null, online ? now : now - 3600e3]);
    db.run(`INSERT INTO room_agents (id, email, book_id, agent_id, name, kind, on_) VALUES (?, ?, ?, ?, ?, 'claude', ?)`, [`id-${name}`, ME, ROOM, agent, name, on ? 1 : 0]);
  };
  let ts = now - 60_000;
  const post = (thread: string, author: string, text: string, o: { agent?: string; reply?: number } = {}) => {
    room.query(`INSERT INTO messages (thread, author, text, ts, kind, agent_name, reply_to) VALUES (?, ?, ?, ?, ?, ?, ?)`).run(thread, author, text, ++ts, o.agent ? "agent" : null, o.agent ?? null, o.reply ?? null);
    return Number((room.query(`SELECT max(id) AS id FROM messages`).get() as { id: number }).id);
  };
  const ack = (msg: number, name: string, status = "doing") =>
    room.query(`INSERT INTO acks (msg_id, agent, email, who, status, ts, name) VALUES (?, ?, ?, 'claude', ?, ?, ?)`).run(msg, `s_${name}`, ME, status, ++ts, name);
  const rowsAfter = (since: number) =>
    room.query(`SELECT id, thread, author, kind, tag, for_who, text, reply_to, agent_name, ts FROM messages WHERE id > ? ORDER BY id`).all(since) as Parameters<InstanceType<typeof Book>["addrInput"]>[1][];
  const to = async (id: number) => (await book.addresses(ROOM, ME, rowsAfter(id - 1))).get(id);
  return { book, db, env, seat, post, ack, to };
}

test("seats: on and online from the agent's process; an agent listening only to another room is not online here", async () => {
  const f = fixture();
  f.seat("claude");
  f.seat("claude-2", { online: false });
  f.seat("claude-3", { on: false });
  f.seat("claude-4");
  f.db.run(`UPDATE agents SET listening_at = ?, listen_room = 'elsewhere' WHERE id = 's_claude-4'`, [Date.now()]);
  expect((await seatsOf(f.env.DB, ME, ROOM)).map((s) => [s.name, s.on, s.online])).toEqual([
    ["claude", true, true],
    ["claude-2", true, false],
    ["claude-3", false, true],
    ["claude-4", true, false],
  ]);
});

test("the room finds the reply's agent and the thread's owner; main has no owner", async () => {
  const f = fixture();
  f.seat("claude");
  f.seat("claude-2");
  // @name.
  expect(await f.to(f.post("main", ME, "@claude-2 sobe a #12"))).toMatchObject({ names: ["claude-2"], by: "at" });
  // A reply to claude-2's message, by the person or by another person.
  const said = f.post("main", ME, "ok, feito", { agent: "claude-2" });
  expect(await f.to(f.post("main", ME, "e o teste?", { reply: said }))).toMatchObject({ names: ["claude-2"], by: "reply" });
  expect(await f.to(f.post("main", OTHER, "valeu", { reply: said }))).toMatchObject({ names: ["claude-2"], by: "reply" });
  // claude-2 acked a request in thread t1: it owns t1, also with no post of its own there.
  const req = f.post("t1", ME, "faz a migração");
  f.ack(req, "claude-2");
  expect(await f.to(f.post("t1", ME, "e agora o rollback"))).toMatchObject({ names: ["claude-2"], by: "owner" });
  // claude posts in t1 later: it is the owner now (the last one).
  f.post("t1", ME, "assumi o rollback", { agent: "claude" });
  expect(await f.to(f.post("t1", ME, "manda o link"))).toMatchObject({ names: ["claude"], by: "owner" });
  // Main never has an owner: ambiguous, both.
  expect(await f.to(f.post("main", ME, "alguém revisa o PR?"))).toMatchObject({ names: ["claude", "claude-2"], by: "any" });
});

test("ambiguous goes to every live agent; an offline thread owner does not hold the message", async () => {
  const f = fixture();
  f.seat("claude");
  f.seat("claude-2", { online: false });
  f.seat("codex");
  const req = f.post("t1", ME, "faz a migração");
  f.ack(req, "claude-2");
  expect(await f.to(f.post("t1", ME, "e agora?"))).toMatchObject({ names: ["claude", "codex"], by: "any" });
});

test("the router's stored address wins over a new computation (once per message and person)", async () => {
  const f = fixture();
  f.seat("claude");
  f.seat("claude-2");
  const id = f.post("main", ME, "sobe a #12");
  f.db.run(`INSERT INTO router_log (book_id, msg_id, email, decision, to_ids, to_names, to_by) VALUES (?, ?, ?, 'wake', ?, ?, 'owner')`, [ROOM, id, ME, JSON.stringify(["id-claude-2"]), JSON.stringify(["claude-2"])]);
  expect(await f.to(id)).toEqual({ ids: ["id-claude-2"], names: ["claude-2"], by: "owner", decided: "wake" });
});

test("listen (roleWake) wakes only the agents in the address, and not for a message the router ignored", async () => {
  const f = fixture();
  f.seat("claude");
  f.seat("claude-2");
  const before = f.post("main", ME, "antes");
  const named = f.post("main", ME, "@claude-2 sobe a #12");
  expect(await f.book.roleWake(ROOM, before, ME, null, { name: "claude" })).toBe(false);
  expect(await f.book.roleWake(ROOM, before, ME, null, { name: "claude-2" })).toBe(true);
  // Ambiguous: both.
  f.post("main", ME, "sobe a #13");
  expect(await f.book.roleWake(ROOM, named, ME, null, { name: "claude" })).toBe(true);
  expect(await f.book.roleWake(ROOM, named, ME, null, { name: "claude-2" })).toBe(true);
  // The router decided "ignore" for the person (they talked to a person): nobody wakes for it.
  const chat = f.post("main", ME, "concordo com a Ana");
  f.db.run(`INSERT INTO router_log (book_id, msg_id, email, decision, to_ids, to_names, to_by) VALUES (?, ?, ?, 'ignore', ?, ?, 'any')`, [ROOM, chat, ME, JSON.stringify(["id-claude", "id-claude-2"]), JSON.stringify(["claude", "claude-2"])]);
  expect(await f.book.roleWake(ROOM, chat - 1, ME, null, { name: "claude" })).toBe(false);
  // A post of claude that names no one does not wake claude-2 (no loop between the two).
  const post = f.post("main", ME, "pronto", { agent: "claude" });
  expect(await f.book.roleWake(ROOM, post - 1, ME, null, { name: "claude-2" })).toBe(false);
});

test("read_room: to_agent is the address, not_for_you = the agent is not in it", async () => {
  const f = fixture();
  for (const q of [
    `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT)`,
    `CREATE TABLE members (book_id TEXT, email TEXT)`,
    `CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, handle TEXT)`,
  ])
    f.db.run(q);
  f.db.run(`INSERT INTO books VALUES (?, 'Room')`, [ROOM]);
  f.db.run(`INSERT INTO members VALUES (?, ?)`, [ROOM, ME]);
  f.seat("claude");
  f.seat("claude-2");
  const named = f.post("main", ME, "@claude-2 sobe a #12");
  const any = f.post("main", ME, "sobe a #13");
  const read = async (me: string) => {
    const out = await f.book.agentRead(ROOM, 0, ME, { agents: ["claude", "claude-2"], me, address: true });
    return Object.fromEntries(out.messages.map((m) => [m.id, [m.to_agent, m.not_for_you]]));
  };
  expect(await read("claude")).toEqual({ [named]: ["claude-2", true], [any]: ["claude, claude-2", undefined] });
  expect(await read("claude-2")).toEqual({ [named]: ["claude-2", undefined], [any]: ["claude, claude-2", undefined] });
});
