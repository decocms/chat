// A new session that listens in a room where its person has no agent gets the person's first agent there
// (src/agentEntity.ts adoptAgent; Viktor, option B, thread 84a670d1). The guards: only a new session (made in the last
// ADOPT_WINDOW, of the CLI, never bound, no launch token), only a member, never when the person has an agent there or
// removed one, never --take. scripts/adopt-listen.test.ts has the same through the MCP handler.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import {
  ADOPT_WINDOW,
  AGENT_ENTITY_ALTERS,
  AGENTS_CONN_INDEX,
  bindAgent,
  type AgentDb,
  type Conn,
} from "../src/agentEntity";
import { ROOM_AGENTS_SCHEMA } from "../src/roomAgents";

const SCHEMA = [
  `CREATE TABLE books (id TEXT PRIMARY KEY, private INTEGER)`,
  `CREATE TABLE users (email TEXT PRIMARY KEY, handle TEXT)`,
  `CREATE TABLE members (book_id TEXT, email TEXT, PRIMARY KEY (book_id, email))`,
  `CREATE TABLE agent_reads (agent TEXT, book_id TEXT, email TEXT, last_id INTEGER, delivered_id INTEGER, name_seen TEXT, PRIMARY KEY (agent, book_id))`,
  `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, model TEXT, created_at INTEGER, seen_at INTEGER, machine_id TEXT, role TEXT)`,
  ...AGENT_ENTITY_ALTERS,
  AGENTS_CONN_INDEX,
  ...ROOM_AGENTS_SCHEMA,
];

/** A D1 shim on bun:sqlite. */
function d1(db: Database): AgentDb {
  const stmt = (sql: string, args: unknown[] = []) => {
    const s = {
      bind: (...a: unknown[]) => stmt(sql, a),
      first: async <T>() => (db.query(sql).get(...(args as string[])) ?? null) as T | null,
      all: async <T>() => ({ results: db.query(sql).all(...(args as string[])) as T[] }),
      run: async () => ({ meta: { changes: db.query(sql).run(...(args as string[])).changes } }),
    };
    return s;
  };
  return { prepare: (sql: string) => stmt(sql) };
}

const NOW = 1_800_000_000_000;

/** Room R: ana and bia are members, nobody has an agent. Room S: ana is a member and has `claude`. Room T: only bia. */
function seeded() {
  const raw = new Database(":memory:");
  for (const q of SCHEMA) raw.run(q);
  raw.run(`INSERT INTO books (id) VALUES ('R'), ('S'), ('T')`);
  raw.run(`INSERT INTO users (email, handle) VALUES ('ana@x.com', 'ana'), ('bia@x.com', 'bia')`);
  raw.run(`INSERT INTO members (book_id, email) VALUES ('R', 'ana@x.com'), ('R', 'bia@x.com'), ('S', 'ana@x.com'), ('T', 'bia@x.com')`);
  raw.run(`INSERT INTO agents (id, email, machine_id, kind, conn_id, state, epoch) VALUES ('a_s', 'ana@x.com', 'M', 'claude', 's_old', 'live', 1)`);
  raw.run(`INSERT INTO room_agents (id, email, book_id, machine_id, agent_id, name, kind, on_) VALUES ('ra_s', 'ana@x.com', 'S', 'M', 'a_s', 'claude', 'claude', 1)`);
  return { raw, db: d1(raw) };
}

/** Ana's session `id`, its connection row made `age` ago. */
function session(raw: Database, id: string, age: number): Conn {
  raw.run(`INSERT INTO agents (id, email, client, created_at, machine_id) VALUES (?, 'ana@x.com', 'claude', ?, 'M')`, [id, NOW - age]);
  return {
    email: "ana@x.com",
    conn: id,
    session: "cc-1",
    machine: "M",
    folder: "f1",
    kind: "claude",
    role: null,
    cli: "1.11.0",
    token: null,
    created: NOW - age,
    on: true,
  };
}

const seats = (raw: Database, book: string) =>
  raw.query(`SELECT ra.name, ra.on_, e.conn_id, coalesce(e.managed, 0) AS managed, e.folder FROM room_agents ra JOIN agents e ON e.id = ra.agent_id WHERE ra.book_id = ?`).all(book);

describe("adoptAgent (bindAgent with adopt)", () => {
  test("a new session gets the person's first agent of the room, on, run by it, not managed", async () => {
    const { raw, db } = seeded();
    const c = session(raw, "s_new", 2 * 60_000);
    const bound = await bindAgent(db, c, "R", NOW, { adopt: true });
    expect(bound?.row.name).toBe("claude");
    expect(bound?.row.conn_id).toBe("s_new");
    expect(bound?.superseded).toBeUndefined();
    expect(seats(raw, "R")).toEqual([{ name: "claude", on_: 1, conn_id: "s_new", managed: 0, folder: "f1" }]);
    // Its next call binds the same agent (step 2), nothing new is made.
    const again = await bindAgent(db, c, "R", NOW + 1000, { adopt: true });
    expect(again?.row.id).toBe(bound!.row.id);
    expect(seats(raw, "R")).toHaveLength(1);
  });

  test("without adopt (any other tool), nothing is made", async () => {
    const { raw, db } = seeded();
    const c = session(raw, "s_new", 60_000);
    expect(await bindAgent(db, c, "R", NOW)).toBeNull();
    expect(seats(raw, "R")).toHaveLength(0);
  });

  test("an old session is not linked", async () => {
    const { raw, db } = seeded();
    const c = session(raw, "s_old2", ADOPT_WINDOW + 60_000);
    expect(await bindAgent(db, c, "R", NOW, { adopt: true })).toBeNull();
    expect(seats(raw, "R")).toHaveLength(0);
  });

  test("a session that already ran an agent (in another room) is not linked", async () => {
    const { raw, db } = seeded();
    const ran = session(raw, "s_ran", 60_000);
    raw.run(`UPDATE agents SET conn_id = 's_ran' WHERE id = 'a_s'`);
    expect(await bindAgent(db, ran, "R", NOW, { adopt: true })).toBeNull();
    // One that read a room with an @name (it lost that agent since) neither.
    const read = session(raw, "s_read", 60_000);
    raw.run(`INSERT INTO agent_reads (agent, book_id, email, last_id, name_seen) VALUES ('s_read', 'S', 'ana@x.com', 1, 'claude')`);
    expect(await bindAgent(db, read, "R", NOW, { adopt: true })).toBeNull();
    expect(seats(raw, "R")).toHaveLength(0);
  });

  test("a connection that is not a Claude Code or Codex session of the CLI is not linked", async () => {
    const { raw, db } = seeded();
    const c = { ...session(raw, "s_mcp", 60_000), session: null };
    expect(await bindAgent(db, c, "R", NOW, { adopt: true })).toBeNull();
    expect(seats(raw, "R")).toHaveLength(0);
  });

  test("a session with a launch token is not adopted", async () => {
    const { raw, db } = seeded();
    const c = { ...session(raw, "s_tok", 60_000), token: { id: "a_gone", nonce: "n" } };
    expect(await bindAgent(db, c, "R", NOW, { adopt: true })).toBeNull();
    expect(seats(raw, "R")).toHaveLength(0);
  });

  test("an existing agent of the person is never taken, and no second one is made", async () => {
    const { raw, db } = seeded();
    const c = session(raw, "s_new", 60_000);
    expect(await bindAgent(db, c, "S", NOW, { adopt: true })).toBeNull();
    expect(seats(raw, "S")).toEqual([{ name: "claude", on_: 1, conn_id: "s_old", managed: 0, folder: null }]);
  });

  test("another person's agent in the room does not count, and is not touched", async () => {
    const { raw, db } = seeded();
    raw.run(`INSERT INTO agents (id, email, machine_id, kind, conn_id, state, epoch) VALUES ('a_bia', 'bia@x.com', 'N', 'claude', 's_bia', 'live', 1)`);
    raw.run(`INSERT INTO room_agents (id, email, book_id, machine_id, agent_id, name, kind, on_) VALUES ('ra_bia', 'bia@x.com', 'R', 'N', 'a_bia', 'claude', 'claude', 1)`);
    const c = session(raw, "s_new", 60_000);
    const bound = await bindAgent(db, c, "R", NOW, { adopt: true });
    expect(bound?.row.email).toBe("ana@x.com");
    expect(raw.query(`SELECT conn_id FROM agents WHERE id = 'a_bia'`).get()).toEqual({ conn_id: "s_bia" });
  });

  test("a room the person is not a member of is refused", async () => {
    const { raw, db } = seeded();
    const c = session(raw, "s_new", 60_000);
    expect(await bindAgent(db, c, "T", NOW, { adopt: true })).toBeNull();
    expect(seats(raw, "T")).toHaveLength(0);
  });

  test("a Sala privada never adopts: only an agent its person switched on reads it", async () => {
    const { raw, db } = seeded();
    raw.run(`UPDATE books SET private = 1 WHERE id = 'R'`);
    const c = session(raw, "s_new", 60_000);
    expect(await bindAgent(db, c, "R", NOW, { adopt: true })).toBeNull();
    expect(seats(raw, "R")).toHaveLength(0);
  });

  test("--take never adopts", async () => {
    const { raw, db } = seeded();
    const c = session(raw, "s_new", 60_000);
    expect(await bindAgent(db, c, "R", NOW, { adopt: true, take: "claude" })).toBeNull();
    expect(seats(raw, "R")).toHaveLength(0);
  });
});
