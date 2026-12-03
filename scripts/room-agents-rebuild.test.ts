// Cleanup step 2 (src/roomAgents.ts ROOM_AGENTS_REBUILD): room_agents in its final shape with a real foreign key to
// agents, every row kept, the old tables dropped; a second run changes nothing; a row with no agent stops it all.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { ROOM_AGENTS_REBUILD } from "../src/roomAgents";

/** A production database before the rebuild: the old shape and its indexes, and the old tables. */
function before() {
  const db = new Database(":memory:");
  db.run("PRAGMA foreign_keys = ON"); // as D1
  for (const q of [
    `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT)`,
    `CREATE TABLE room_agents (id TEXT PRIMARY KEY, email TEXT NOT NULL, book_id TEXT NOT NULL, machine_id TEXT, session_id TEXT, agent_id TEXT, name TEXT NOT NULL, kind TEXT, role TEXT, persona_id TEXT, on_ INTEGER NOT NULL DEFAULT 0, epoch INTEGER NOT NULL DEFAULT 0, lease_at INTEGER, bound_at INTEGER, prev_agent_id TEXT, seat_nonce TEXT, started_at INTEGER, switched_at INTEGER, runner_at INTEGER)`,
    `CREATE UNIQUE INDEX room_agents_session ON room_agents (book_id, session_id) WHERE session_id IS NOT NULL`,
    `CREATE UNIQUE INDEX room_agents_name ON room_agents (email, book_id, name)`,
    `CREATE UNIQUE INDEX room_agents_agent_one ON room_agents (agent_id)`,
    `CREATE TABLE machine_rooms (machine_id TEXT, book_id TEXT, on_ INTEGER, PRIMARY KEY (machine_id, book_id))`,
    `CREATE TABLE agent_rooms (agent TEXT, book_id TEXT, delivery INTEGER, PRIMARY KEY (agent, book_id))`,
    `CREATE TABLE persona_rooms (persona_id TEXT, book_id TEXT, on_ INTEGER, PRIMARY KEY (persona_id, book_id))`,
  ])
    db.run(q);
  db.run(`INSERT INTO agents VALUES ('a_1', 'me'), ('a_2', 'me')`);
  db.run(`INSERT INTO room_agents (id, email, book_id, machine_id, session_id, agent_id, name, kind, persona_id, on_, epoch, switched_at, runner_at, started_at)
    VALUES ('r1', 'me', 'room', 'm_1', 'sess', 'a_1', 'claude', 'claude', 'p_1', 1, 3, 10, 11, 12), ('r2', 'me', 'room', NULL, NULL, 'a_2', 'claude-2', 'claude', NULL, 0, 0, NULL, NULL, NULL)`);
  db.run(`INSERT INTO machine_rooms VALUES ('m_1', 'room', 1)`);
  return db;
}
/** A D1 batch: one transaction. */
const batch = (db: Database) => db.transaction(() => ROOM_AGENTS_REBUILD.forEach((q) => db.run(q)))();
const rows = (db: Database) => db.query(`SELECT * FROM room_agents ORDER BY id`).all();
const tables = (db: Database) => (db.query(`SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name`).all() as { name: string }[]).map((r) => r.name);

test("the rebuild keeps every row, drops the old columns and tables, and adds the foreign key", () => {
  const db = before();
  batch(db);
  expect(rows(db)).toEqual([
    { id: "r1", email: "me", book_id: "room", machine_id: "m_1", agent_id: "a_1", name: "claude", kind: "claude", role: null, persona_id: "p_1", on_: 1, switched_at: 10, runner_at: 11, started_at: 12, off_reason: null, off_at: null, removed_at: null, hook_review_at: null },
    { id: "r2", email: "me", book_id: "room", machine_id: null, agent_id: "a_2", name: "claude-2", kind: "claude", role: null, persona_id: null, on_: 0, switched_at: null, runner_at: null, started_at: null, off_reason: null, off_at: null, removed_at: null, hook_review_at: null },
  ]);
  expect(tables(db)).toEqual(["agents", "room_agents"]);
  expect(db.query(`SELECT * FROM pragma_foreign_key_list('room_agents')`).get()).toMatchObject({ table: "agents", from: "agent_id", to: "id" });
  // The foreign key and NOT NULL hold; the indexes are back.
  expect(() => db.run(`INSERT INTO room_agents (id, email, book_id, agent_id, name) VALUES ('r3', 'me', 'room', 'a_none', 'x')`)).toThrow();
  expect(() => db.run(`INSERT INTO room_agents (id, email, book_id, agent_id, name) VALUES ('r3', 'me', 'room', NULL, 'x')`)).toThrow();
  expect(() => db.run(`INSERT INTO room_agents (id, email, book_id, agent_id, name) VALUES ('r3', 'me', 'room', 'a_1', 'y')`)).toThrow(); // one row per agent
  expect(() => db.run(`DELETE FROM agents WHERE id = 'a_1'`)).toThrow();
  // A second run (two isolates at once): the same rows.
  batch(db);
  expect(rows(db)).toHaveLength(2);
  expect(tables(db)).toEqual(["agents", "room_agents"]);
});

test("a row whose agent does not exist stops the rebuild: nothing changes", () => {
  const db = before();
  db.run(`INSERT INTO room_agents (id, email, book_id, agent_id, name) VALUES ('r9', 'me', 'room', 'a_gone', 'x')`);
  expect(() => batch(db)).toThrow();
  expect(tables(db)).toEqual(["agent_rooms", "agents", "machine_rooms", "persona_rooms", "room_agents"]);
  expect(rows(db)).toHaveLength(3);
  expect((rows(db)[0] as { session_id: string }).session_id).toBe("sess");
});
