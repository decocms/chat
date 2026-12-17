// Name collisions (refs plan PR 3, shared/refs/collide.ts): an agent's full form `<handle>-<agent>` must read as one
// thing in its room. The pure checks, then the app's create, rename and handle change over D1 (bun:sqlite).
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { freeName } from "../shared/agentNames";
import {
  agentClashes,
  agentFullName,
  agentTagOf,
  handleClashes,
  ownerHandle,
  roomClashes,
  type NamesRoom,
} from "../shared/refs";
import { addAgent, renameAgent } from "../src/agentAdmin";
import { setHandle } from "../src/profile";
import { namesRoom } from "../src/refsNames";
import { ROOM_AGENTS_SCHEMA } from "../src/roomAgents";
import { HANDLES_OWNER_INDEX, HANDLES_TABLE } from "../src/handles";
import { entityColumns } from "./agentEntityFixture";

const ANA = "ana@x",
  BRUNA = "bruna@x",
  XANA = "xana@x";

test("full form: handle-name, folded; no handle = the email's local part", () => {
  expect(agentFullName("claude", "bruna")).toBe("bruna-claude");
  expect(agentTagOf("claude", "b@x", {})).toBe("b-claude");
  expect(agentTagOf("claude", "b@x", { "b@x": "Bruna" })).toBe("bruna-claude");
  expect(ownerHandle("Bruna.S@x", null)).toBe("bruna.s");
  expect(ownerHandle("b@x", "Brúna")).toBe("bruna");
});

test("check 1: an agent's full form is not a member's @handle", () => {
  // A person with a handle like gimenes-x now shares the agent's space: ana-claude.
  const room: NamesRoom = {
    people: [
      { email: ANA, handle: "ana" },
      { email: BRUNA, handle: "ana-claude" },
    ],
    agents: [],
  };
  expect(agentClashes(room, { email: ANA, name: "claude" })).toEqual([
    { full: "ana-claude", agent: "", with: { person: BRUNA } },
  ]);
  expect(agentClashes(room, { email: ANA, name: "codex" })).toEqual([]);
});

test("check 2: an agent's full form is not another agent's full form", () => {
  // ana's x-claude and ana-x's claude both read @ana-x-claude.
  const room: NamesRoom = {
    people: [
      { email: ANA, handle: "ana" },
      { email: XANA, handle: "ana-x" },
    ],
    agents: [{ id: "r1", email: XANA, name: "claude" }],
  };
  expect(agentClashes(room, { email: ANA, name: "x-claude" })).toEqual([
    { full: "ana-x-claude", agent: "", with: { agent: "r1" } },
  ]);
  // An agent is not compared with itself.
  expect(agentClashes(room, { id: "r1", email: XANA, name: "claude" })).toEqual(
    [],
  );
});

test("check 3: a new @handle is not a full form here, and its agents' new full forms do not clash", () => {
  const room: NamesRoom = {
    people: [
      { email: ANA, handle: "ana" },
      { email: BRUNA, handle: "bruna" },
    ],
    agents: [
      { id: "r1", email: ANA, name: "claude" },
      { id: "r2", email: BRUNA, name: "codex" },
    ],
  };
  expect(handleClashes(room, BRUNA, "ana-claude")).toEqual([
    { full: "ana-claude", agent: "r1", with: { person: BRUNA } },
  ]);
  // ana takes "x": her claude reads @x-claude, which is no one's here.
  expect(handleClashes(room, ANA, "x")).toEqual([]);
  // The old order is not a full form any more.
  expect(handleClashes(room, BRUNA, "claude-ana")).toEqual([]);
  // A handle change that makes your own agent's full form equal a member's handle.
  const r2: NamesRoom = {
    people: [
      { email: ANA, handle: "ana" },
      { email: BRUNA, handle: "z-claude" },
    ],
    agents: [{ id: "r1", email: ANA, name: "claude" }],
  };
  expect(handleClashes(r2, ANA, "z")).toEqual([
    { full: "z-claude", agent: "r1", with: { person: BRUNA } },
  ]);
});

test("the audit lists each clash once", () => {
  const room: NamesRoom = {
    people: [
      { email: ANA, handle: "ana" },
      { email: XANA, handle: "ana-x" },
      { email: BRUNA, handle: "ana-claude" },
    ],
    agents: [
      { id: "r1", email: XANA, name: "claude" },
      { id: "r2", email: ANA, name: "x-claude" },
      { id: "r3", email: ANA, name: "claude" },
    ],
  };
  expect(roomClashes(room)).toEqual([
    { full: "ana-x-claude", agent: "r1", with: { agent: "r2" } },
    { full: "ana-claude", agent: "r3", with: { person: BRUNA } },
  ]);
});

test("freeName skips a blocked name", () => {
  expect(freeName("claude", ["claude"], (n) => n === "claude-2")).toBe(
    "claude-3",
  );
});

function d1(sqlite: Database) {
  const prep = (sql: string) => {
    let args: unknown[] = [];
    const st = {
      bind: (...a: unknown[]) => ((args = a), st),
      first: async () => sqlite.query(sql).get(...(args as never[])) ?? null,
      all: async () => ({
        results: sqlite.query(sql).all(...(args as never[])),
      }),
      run: async () => ({
        meta: { changes: sqlite.query(sql).run(...(args as never[])).changes },
      }),
    };
    return st;
  };
  return {
    prepare: prep,
    batch: async (sts: { run(): Promise<unknown> }[]) =>
      Promise.all(sts.map((s) => s.run())),
  } as unknown as D1Database;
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
    HANDLES_TABLE,
    HANDLES_OWNER_INDEX,
  ])
    sqlite.run(q);
  entityColumns(sqlite);
  sqlite.run(`INSERT INTO books VALUES (?, 'A')`, [ROOM]);
  sqlite.run(
    `INSERT INTO machines (id, email, name, kind) VALUES (?, ?, 'mac', 'herdr')`,
    [MAC, ANA],
  );
  sqlite.run(`INSERT INTO members VALUES (?, ?), (?, ?)`, [
    ROOM,
    ANA,
    ROOM,
    BRUNA,
  ]);
  sqlite.run(
    `INSERT INTO users (email, handle) VALUES (?, 'ana'), (?, 'ana-claude')`,
    [ANA, BRUNA],
  );
  return { sqlite, db: d1(sqlite) };
}

test("add: a name whose full form is a member's @handle is refused; a picked name skips it", async () => {
  const w = world();
  expect(
    await addAgent(w.db as never, ANA, {
      book: ROOM,
      machine: MAC,
      kind: "claude",
      name: "claude",
    }),
  ).toEqual({
    error: "this name would read like another person or agent in this room",
    status: 409,
  });
  expect(
    await addAgent(w.db as never, ANA, {
      book: ROOM,
      machine: MAC,
      kind: "claude",
    }),
  ).toMatchObject({ name: "claude-2" });
});

test("rename: a name whose full form clashes is refused", async () => {
  const w = world();
  const made = (await addAgent(w.db as never, ANA, {
    book: ROOM,
    machine: MAC,
    kind: "claude",
    name: "codex",
  })) as { id: string };
  expect(
    await renameAgent(w.db as never, ANA, ROOM, made.id, "claude"),
  ).toMatchObject({ status: 409 });
  expect(
    await renameAgent(w.db as never, ANA, ROOM, made.id, "revisor"),
  ).toEqual({ ok: true, name: "revisor" });
});

test("handle: taking a handle that is an agent's full form in your room is refused", async () => {
  const w = world();
  await addAgent(w.db as never, ANA, {
    book: ROOM,
    machine: MAC,
    kind: "claude",
    name: "revisor",
  });
  expect(await setHandle(w.db, BRUNA, "ana-revisor")).toEqual({
    error: "taken",
    taken_by: "agent",
    handle: "ana-revisor",
  });
  expect(await setHandle(w.db, BRUNA, "bruna")).toEqual({ handle: "bruna" });
  // Ana changing her handle to "zz" makes her agent @zz-revisor: fine here. To "xx" while bruna is @xx-revisor: refused.
  w.sqlite.run(`UPDATE users SET handle = 'xx-revisor' WHERE email = ?`, [
    BRUNA,
  ]);
  expect(await setHandle(w.db, ANA, "xx")).toEqual({
    error: "taken",
    taken_by: "agent",
    handle: "xx",
  });
  expect(await setHandle(w.db, ANA, "zz")).toEqual({ handle: "zz" });
  expect(
    (await namesRoom(w.db as never, ROOM)).agents.map((a) => a.name),
  ).toEqual(["revisor"]);
});
