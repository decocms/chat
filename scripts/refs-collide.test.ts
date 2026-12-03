// Name collisions (refs plan PR 3, shared/refs/collide.ts): an agent's full form `<agent>-<handle>` must read as one
// thing in its room. The pure checks, then the app's create, rename and handle change over D1 (bun:sqlite).
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { freeName } from "../shared/agentNames";
import { agentClashes, agentFullName, handleClashes, ownerHandle, roomClashes, type NamesRoom } from "../shared/refs";
import { addAgent, renameAgent } from "../src/agentAdmin";
import { setHandle } from "../src/profile";
import { namesRoom } from "../src/refsNames";
import { ROOM_AGENTS_SCHEMA } from "../src/roomAgents";
import { entityColumns } from "./agentEntityFixture";

const ANA = "ana@x",
  BRUNA = "bruna@x",
  XANA = "xana@x";

test("full form: name-handle, folded; no handle = the email's local part", () => {
  expect(agentFullName("claude", "bruna")).toBe("claude-bruna");
  expect(ownerHandle("Bruna.S@x", null)).toBe("bruna.s");
  expect(ownerHandle("b@x", "Brúna")).toBe("bruna");
});

test("check 1: an agent's full form is not a member's @handle", () => {
  const room: NamesRoom = { people: [{ email: ANA, handle: "ana" }, { email: BRUNA, handle: "claude-ana" }], agents: [] };
  expect(agentClashes(room, { email: ANA, name: "claude" })).toEqual([{ full: "claude-ana", agent: "", with: { person: BRUNA } }]);
  expect(agentClashes(room, { email: ANA, name: "codex" })).toEqual([]);
});

test("check 2: an agent's full form is not another agent's full form", () => {
  // ana's claude-x and x-ana's claude both read @claude-x-ana.
  const room: NamesRoom = {
    people: [{ email: ANA, handle: "ana" }, { email: XANA, handle: "x-ana" }],
    agents: [{ id: "r1", email: XANA, name: "claude" }],
  };
  expect(agentClashes(room, { email: ANA, name: "claude-x" })).toEqual([{ full: "claude-x-ana", agent: "", with: { agent: "r1" } }]);
  // An agent is not compared with itself.
  expect(agentClashes(room, { id: "r1", email: XANA, name: "claude" })).toEqual([]);
});

test("check 3: a new @handle is not a full form here, and its agents' new full forms do not clash", () => {
  const room: NamesRoom = {
    people: [{ email: ANA, handle: "ana" }, { email: BRUNA, handle: "bruna" }],
    agents: [{ id: "r1", email: ANA, name: "claude" }, { id: "r2", email: BRUNA, name: "codex" }],
  };
  expect(handleClashes(room, BRUNA, "claude-ana")).toEqual([{ full: "claude-ana", agent: "r1", with: { person: BRUNA } }]);
  // ana takes "x": her claude reads @claude-x, which is no one's here.
  expect(handleClashes(room, ANA, "x")).toEqual([]);
  // "claude-ana-x" is not a full form here.
  expect(handleClashes(room, BRUNA, "claude-ana-x")).toEqual([]);
  // A handle change that makes your own agent's full form equal a member's handle.
  const r2: NamesRoom = { people: [{ email: ANA, handle: "ana" }, { email: BRUNA, handle: "claude-z" }], agents: [{ id: "r1", email: ANA, name: "claude" }] };
  expect(handleClashes(r2, ANA, "z")).toEqual([{ full: "claude-z", agent: "r1", with: { person: BRUNA } }]);
});

test("the audit lists each clash once", () => {
  const room: NamesRoom = {
    people: [{ email: ANA, handle: "ana" }, { email: XANA, handle: "x-ana" }, { email: BRUNA, handle: "claude-ana" }],
    agents: [{ id: "r1", email: XANA, name: "claude" }, { id: "r2", email: ANA, name: "claude-x" }, { id: "r3", email: ANA, name: "claude" }],
  };
  expect(roomClashes(room)).toEqual([
    { full: "claude-x-ana", agent: "r1", with: { agent: "r2" } },
    { full: "claude-ana", agent: "r3", with: { person: BRUNA } },
  ]);
});

test("freeName skips a blocked name", () => {
  expect(freeName("claude", ["claude"], (n) => n === "claude-2")).toBe("claude-3");
});

function d1(sqlite: Database) {
  const prep = (sql: string) => {
    let args: unknown[] = [];
    const st = {
      bind: (...a: unknown[]) => ((args = a), st),
      first: async () => sqlite.query(sql).get(...(args as never[])) ?? null,
      all: async () => ({ results: sqlite.query(sql).all(...(args as never[])) }),
      run: async () => ({ meta: { changes: sqlite.query(sql).run(...(args as never[])).changes } }),
    };
    return st;
  };
  return { prepare: prep, batch: async (sts: { run(): Promise<unknown> }[]) => Promise.all(sts.map((s) => s.run())) } as unknown as D1Database;
}

const ROOM = "roomaaaaaaaa",
  MAC = `m_${"a".repeat(32)}`;
function world() {
  const sqlite = new Database(":memory:");
  for (const q of [
    `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, role TEXT, machine_id TEXT, persona_id TEXT, listening_at INTEGER, listen_room TEXT, seen_at INTEGER, created_at INTEGER)`,
    `CREATE TABLE members (book_id TEXT, email TEXT, PRIMARY KEY (book_id, email))`,
    `CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, handle TEXT UNIQUE)`,
    `CREATE TABLE machines (id TEXT PRIMARY KEY, email TEXT, name TEXT, kind TEXT, kinds TEXT, seen_at INTEGER, created_at INTEGER)`,
    `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT)`,
    ...ROOM_AGENTS_SCHEMA,
  ])
    sqlite.run(q);
  entityColumns(sqlite);
  sqlite.run(`INSERT INTO books VALUES (?, 'A')`, [ROOM]);
  sqlite.run(`INSERT INTO machines (id, email, name, kind) VALUES (?, ?, 'mac', 'herdr')`, [MAC, ANA]);
  sqlite.run(`INSERT INTO members VALUES (?, ?), (?, ?)`, [ROOM, ANA, ROOM, BRUNA]);
  sqlite.run(`INSERT INTO users (email, handle) VALUES (?, 'ana'), (?, 'claude-ana')`, [ANA, BRUNA]);
  return { sqlite, db: d1(sqlite) };
}

test("add: a name whose full form is a member's @handle is refused; a picked name skips it", async () => {
  const w = world();
  expect(await addAgent(w.db as never, ANA, { book: ROOM, machine: MAC, kind: "claude", name: "claude" })).toEqual({
    error: "this name would read like another person or agent in this room",
    status: 409,
  });
  expect(await addAgent(w.db as never, ANA, { book: ROOM, machine: MAC, kind: "claude" })).toMatchObject({ name: "claude-2" });
});

test("rename: a name whose full form clashes is refused", async () => {
  const w = world();
  const made = (await addAgent(w.db as never, ANA, { book: ROOM, machine: MAC, kind: "claude", name: "codex" })) as { id: string };
  expect(await renameAgent(w.db as never, ANA, ROOM, made.id, "claude")).toMatchObject({ status: 409 });
  expect(await renameAgent(w.db as never, ANA, ROOM, made.id, "revisor")).toEqual({ ok: true, name: "revisor" });
});

test("handle: taking a handle that is an agent's full form in your room is refused", async () => {
  const w = world();
  await addAgent(w.db as never, ANA, { book: ROOM, machine: MAC, kind: "claude", name: "revisor" });
  expect(await setHandle(w.db, BRUNA, "revisor-ana")).toEqual({ error: "taken" });
  expect(await setHandle(w.db, BRUNA, "bruna")).toEqual({ handle: "bruna" });
  // Ana changing her handle to "zz" makes her agent @revisor-zz: fine here. To "xx" while bruna is @revisor-xx: refused.
  w.sqlite.run(`UPDATE users SET handle = 'revisor-xx' WHERE email = ?`, [BRUNA]);
  expect(await setHandle(w.db, ANA, "xx")).toEqual({ error: "taken" });
  expect(await setHandle(w.db, ANA, "zz")).toEqual({ handle: "zz" });
  expect((await namesRoom(w.db as never, ROOM)).agents.map((a) => a.name)).toEqual(["revisor"]);
});
