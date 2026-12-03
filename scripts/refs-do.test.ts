// Refs plan, item 5: the room writes ids (written, not read yet). The actual Book over in-memory SQLite, with D1 as a
// second bun:sqlite database: a post stores its agent and its refs without a new rev, an ack, a claim and a receipt
// store their agent, and an edit resolves its refs again and sends them in msgEdit.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { CURRENT_REV_SQL } from "../src/bookChanges";
import { ROOM_AGENTS_SCHEMA } from "../src/roomAgents";
import { entityColumns, toEntities } from "./agentEntityFixture";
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

const ME = "ana@test.local",
  OTHER = "bruna@test.local",
  ROOM = "room01";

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
    `CREATE TABLE machines (id TEXT PRIMARY KEY, email TEXT, name TEXT, kind TEXT, seen_at INTEGER, created_at INTEGER)`,
    `CREATE TABLE members (book_id TEXT, email TEXT)`,
    `CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, handle TEXT)`,
    `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT, owner TEXT)`,
    `CREATE TABLE sandboxes (email TEXT, book_id TEXT, name TEXT)`,
    `CREATE TABLE router_log (book_id TEXT, msg_id INTEGER, email TEXT, arm TEXT, decision TEXT, why TEXT, source TEXT, reply_id INTEGER, ms INTEGER, cost REAL, text TEXT, ts INTEGER, to_ids TEXT, to_names TEXT, to_by TEXT, PRIMARY KEY (book_id, msg_id, email))`,
    ...ROOM_AGENTS_SCHEMA,
  ])
    db.run(q);
  entityColumns(db);
  db.run(`INSERT INTO books VALUES (?, 'Room', ?)`, [ROOM, ME]);
  db.run(`INSERT INTO members VALUES (?, ?), (?, ?)`, [ROOM, ME, ROOM, OTHER]);
  db.run(`INSERT INTO users VALUES (?, 'Ana', 'ana'), (?, 'Bruna', 'bruna')`, [ME, OTHER]);
  for (const [email, name] of [[ME, "claude"], [OTHER, "claude"]]) {
    const conn = `s_${email[0]}`;
    db.run(`INSERT INTO agents (id, email, client, seen_at) VALUES (?, ?, 'claude-code', ?)`, [conn, email, Date.now()]);
    db.run(`INSERT INTO room_agents (id, email, book_id, agent_id, name, kind, on_) VALUES (?, ?, ?, ?, ?, 'claude', 1)`, [`r${email[0]}`, email, ROOM, conn, name]);
  }
  toEntities(db);
  const pending: Promise<unknown>[] = [];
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
    waitUntil: (p: Promise<unknown>) => void pending.push(Promise.resolve(p).catch(() => {})),
    getWebSockets: () => [],
    getTags: () => [],
    blockConcurrencyWhile: (fn: () => unknown) => fn(),
  };
  const env = { DB: d1(db) } as unknown as ConstructorParameters<typeof Book>[1];
  const book = new Book(ctx as unknown as ConstructorParameters<typeof Book>[0], env);
  Object.assign(book, { env, ctx });
  book.set("book_id", ROOM);
  const agentId = (email: string) => (db.query(`SELECT agent_id FROM room_agents WHERE email = ?`).get(email) as { agent_id: string }).agent_id;
  const settle = async () => {
    while (pending.length) await Promise.all(pending.splice(0));
  };
  const rev = () => (room.query(CURRENT_REV_SQL).get() as { rev: number }).rev;
  const row = (id: number) => room.query(`SELECT agent_id, refs FROM messages WHERE id = ?`).get(id) as { agent_id: string | null; refs: string | null };
  return { book, room, db, agentId, settle, rev, row };
}

test("a post stores its agent and who it mentions; the refs write does not bump rev", async () => {
  const f = fixture();
  const a = f.agentId(ME);
  const posted = (await f.book.agentPost(ROOM, ME, "@claude-bruna e @bruna, olhem", "main", [], "", false, false, undefined, undefined, undefined, "s_a", undefined, "claude", "claude", false, false, a)) as { id: number };
  const r0 = f.rev();
  await f.settle();
  expect(f.rev()).toBe(r0);
  const row = f.row(posted.id);
  expect(row.agent_id).toBe(a);
  expect(JSON.parse(row.refs!)).toEqual({
    people: [{ email: OTHER, start: 16, end: 22 }],
    agents: [{ agent_id: f.agentId(OTHER), start: 0, end: 13, addresses: false }],
    unresolved: [],
  });
  // A message with no @tag gets empty refs (no D1 read).
  const plain = f.book.addMessage("main", OTHER, "bom dia");
  await f.settle();
  expect(JSON.parse(f.row(plain.id).refs!)).toEqual({ people: [], agents: [], unresolved: [] });
});

test("ack, claim and receipt store the agent id", async () => {
  const f = fixture();
  const a = f.agentId(ME);
  const m = f.book.addMessage("t1", ME, "alguém revisa?");
  await f.book.agentAckClaim(ROOM, "s_a", ME, "Claude", m.id, "doing", "", { name: "claude", kind: "claude", id: a });
  expect(f.room.query(`SELECT agent_id FROM acks WHERE msg_id = ?`).get(m.id)).toEqual({ agent_id: a });
  f.book.receipt({ agent: "s_a", email: ME, who: "Claude", read: m.id, delivered: m.id, name: "claude", kind: "claude", agent_id: a });
  expect(f.room.query(`SELECT agent_id FROM receipts WHERE agent = 's_a'`).get()).toEqual({ agent_id: a });
  // A later receipt without the id keeps it.
  f.book.receipt({ agent: "s_a", email: ME, who: "Claude", read: m.id, delivered: m.id });
  expect(f.room.query(`SELECT agent_id FROM receipts WHERE agent = 's_a'`).get()).toEqual({ agent_id: a });
});

test("an edit resolves its refs again and sends them in msgEdit", async () => {
  const f = fixture();
  const m = f.book.addMessage("main", ME, "oi @bruna");
  await f.settle();
  const sent: unknown[] = [];
  Object.assign(f.book, { broadcastAbout: (_id: number, data: unknown) => sent.push(data) });
  expect(await f.book.changeMessage(m.id, { email: ME, agent: false }, "na verdade @claude")).toEqual({ ok: true });
  const refs = { people: [], agents: [{ agent_id: f.agentId(ME), start: 11, end: 18, addresses: true }], unresolved: [] };
  expect(JSON.parse(f.row(m.id).refs!)).toEqual(refs);
  expect(sent).toEqual([{ t: "msgEdit", id: m.id, text: "na verdade @claude", edited: expect.any(Number), refs }]);
});
