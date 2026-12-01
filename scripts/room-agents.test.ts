// Agents (src/agentEntity.ts, owner Dec 2026): one entity = one agent, one room row per agent, and a session binds
// it. The tests: the one-time move of every seat to an agent (idempotent, nothing deleted), /clear and a new Claude in
// the same folder come back to the same agent and name, a new session supersedes the live one by epoch, no session
// renames an agent, a session on another machine is refused, names are made only when an agent is made (atomic,
// unique per person and room), and the runner's token. D1 is a bun:sqlite stand-in; a batch is one transaction, as
// in D1.
import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { expect, mock, test } from "bun:test";
import { AgentRefused, bindAgent, evictedIn, removedIn, type Conn } from "../src/agentEntity";
import { AGENTS_ENTITY, ROOM_AGENTS_BACKFILL, ROOM_AGENTS_ONE_PER_PERSONA, ROOM_AGENTS_SCHEMA, runnerSeats, seatOf, sessionOf } from "../src/roomAgents";
import { deletePersona, renamePersona } from "../src/personas";
import { NAME_KEEP } from "../shared/agentNames";
import { entityColumns, toEntities } from "./agentEntityFixture";

// src/agentNames.ts reads LISTEN_FRESH from src/person.ts, which imports the Workers runtime.
mock.module("cloudflare:workers", () => ({
  DurableObject: class {},
  WorkerEntrypoint: class {},
  env: {},
}));
const { selfIn } = await import("../src/agentNames");

function d1(sqlite: Database) {
  const prep = (sql: string) => {
    let args: unknown[] = [];
    const st = {
      bind(...values: unknown[]) {
        args = values;
        return st;
      },
      async first() {
        return sqlite.query(sql).get(...(args as never[])) ?? null;
      },
      async all() {
        return { results: sqlite.query(sql).all(...(args as never[])) };
      },
      async run() {
        return st.runNow();
      },
      runNow() {
        const r = sqlite.query(sql).run(...(args as never[]));
        return { meta: { changes: r.changes } };
      },
    };
    return st;
  };
  return {
    prepare: prep,
    async batch(sts: { runNow(): unknown }[]) {
      return sqlite.transaction(() => sts.map((s) => s.runNow()))();
    },
  } as unknown as D1Database;
}

const ME = "me@test.local";
const OTHER = "other@test.local";
const MAC = `m_${"a".repeat(32)}`;
const PC = `m_${"b".repeat(32)}`;
const ROOM = "roomaaaaaaaa";
const ROOM_B = "roombbbbbbbb";
const FOLDER = "f".repeat(32);
const FOLDER_2 = "e".repeat(32);

/** index: false = a database from before the move to agents (the old migrations write seats in the old shape). */
function world({ index = true } = {}) {
  const sqlite = new Database(":memory:");
  for (const q of [
    `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, role TEXT, machine_id TEXT, persona_id TEXT, listening_at INTEGER, listen_room TEXT, seen_at INTEGER, created_at INTEGER)`,
    `CREATE TABLE members (book_id TEXT, email TEXT, claude_on INTEGER, PRIMARY KEY (book_id, email))`,
    `CREATE TABLE machines (id TEXT PRIMARY KEY, email TEXT, name TEXT, kind TEXT, seen_at INTEGER, created_at INTEGER)`,
    `CREATE TABLE machine_rooms (machine_id TEXT, book_id TEXT, on_ INTEGER, PRIMARY KEY (machine_id, book_id))`,
    `CREATE TABLE agent_rooms (agent TEXT, book_id TEXT, delivery INTEGER, name TEXT, PRIMARY KEY (agent, book_id))`,
    `CREATE TABLE agent_personas (id TEXT PRIMARY KEY, email TEXT, name TEXT, machine_id TEXT, kind TEXT, main INTEGER, created_at INTEGER)`,
    `CREATE UNIQUE INDEX agent_personas_name ON agent_personas (email, name)`,
    `CREATE TABLE persona_rooms (persona_id TEXT, book_id TEXT, on_ INTEGER, PRIMARY KEY (persona_id, book_id))`,
    `CREATE TABLE router_log (book_id TEXT, msg_id INTEGER, email TEXT, decision TEXT, to_ids TEXT, PRIMARY KEY (book_id, msg_id, email))`,
    ...ROOM_AGENTS_SCHEMA,
  ])
    sqlite.run(q);
  entityColumns(sqlite);
  if (index) toEntities(sqlite); // the unique index on room_agents.agent_id, as on a new database
  sqlite.run(`INSERT INTO members (book_id, email, claude_on) VALUES (?, ?, 1), (?, ?, NULL), (?, ?, 1)`, [ROOM, ME, ROOM_B, ME, ROOM, OTHER]);
  sqlite.run(`INSERT INTO machines VALUES (?, ?, 'mac', 'herdr', 1, 1), (?, ?, 'pc', 'herdr', 1, 1)`, [MAC, ME, PC, ME]);
  /** A connection (one Claude session), made now: what binds after it is newer (the clock moves on first). */
  const agent = (id: string, client = "claude-code", machine: string | null = MAC, persona: string | null = null, seen = Date.now()) => {
    const at = Date.now();
    sqlite.run(`INSERT INTO agents (id, email, client, machine_id, persona_id, seen_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`, [id, ME, client, machine, persona, seen, at]);
    while (Date.now() <= at + 1);
  };
  const seats = (book = ROOM) =>
    sqlite.query(`SELECT name, agent_id, session_id, persona_id, on_, epoch FROM room_agents WHERE book_id = ? ORDER BY name`).all(book) as {
      name: string;
      agent_id: string | null;
      session_id: string | null;
      persona_id: string | null;
      on_: number;
      epoch: number;
    }[];
  const agents = (book = ROOM) =>
    sqlite
      .query(
        `SELECT ra.name, e.id, e.conn_id, e.claude_session_id, e.epoch, e.state, e.folder, e.machine_id FROM room_agents ra JOIN agents e ON e.id = ra.agent_id WHERE ra.book_id = ? ORDER BY ra.name`,
      )
      .all(book) as { name: string; id: string; conn_id: string | null; claude_session_id: string | null; epoch: number; state: string; folder: string | null; machine_id: string | null }[];
  return { sqlite, db: d1(sqlite), agent, seats, agents };
}

/** A Claude session that calls: its connection, raw session id, folder, and the runner's token when it has one. */
const call = (agent: string, o: { session?: string; folder?: string | null; seat?: string | null; role?: string; take?: string } = {}) => ({
  agent,
  email: ME,
  client: "claude-code",
  session: o.session ?? null,
  folder: o.folder ?? null,
  role: o.role ?? null,
  seat: seatOf(o.seat ?? null),
});

test("the move to agents: every seat gets its agent, nothing is deleted, agent_id is unique, and it runs again with no change", () => {
  const w = world();
  const ins = `INSERT INTO room_agents (id, email, book_id, machine_id, session_id, agent_id, name, kind, persona_id, on_, epoch, lease_at, bound_at, seat_nonce, prev_agent_id) VALUES (?, ?, ?, ?, ?, ?, ?, 'claude', ?, ?, ?, ?, ?, ?, ?)`;
  w.agent("s_live");
  w.sqlite.run(ins, ["11111111-0000-4000-8000-000000000001", ME, ROOM, MAC, "sess-1", "s_live", "claude", null, 1, 3, 500, 400, null, "s_old"]);
  w.sqlite.run(ins, ["11111111-0000-4000-8000-000000000002", ME, ROOM, MAC, null, null, "bugmac", "p_bug", 0, 0, null, null, "a".repeat(32), null]);
  w.sqlite.run(ins, ["11111111-0000-4000-8000-000000000003", ME, ROOM_B, null, null, null, "claude-3", null, 1, 0, null, null, null, null]);
  w.sqlite.run(ins, ["11111111-0000-4000-8000-000000000004", OTHER, ROOM, MAC, null, null, "claude", null, 1, 0, null, null, null, null]);
  toEntities(w.sqlite);
  const all = () => w.sqlite.query(`SELECT ra.id, ra.name, ra.agent_id, e.conn_id, e.prev_conn_id, e.claude_session_id, e.epoch, e.state, e.nonce, e.machine_id, e.persona_id FROM room_agents ra JOIN agents e ON e.id = ra.agent_id ORDER BY ra.id`).all();
  const first = all();
  expect(first).toHaveLength(4);
  expect(first[0]).toEqual({
    id: "11111111-0000-4000-8000-000000000001",
    name: "claude",
    agent_id: "a_11111111000040008000000000000001",
    conn_id: "s_live",
    prev_conn_id: "s_old",
    claude_session_id: "sess-1",
    epoch: 3,
    state: "live",
    nonce: null,
    machine_id: MAC,
    persona_id: null,
  });
  expect(first[1]).toMatchObject({ name: "bugmac", conn_id: null, state: "idle", nonce: "a".repeat(32), persona_id: "p_bug" });
  toEntities(w.sqlite);
  toEntities(w.sqlite);
  expect(all()).toEqual(first);
  expect(w.sqlite.query(`SELECT count(*) AS n FROM agents WHERE id LIKE 'a!_%' ESCAPE '!'`).get()).toEqual({ n: 4 });
  // One agent, one room row.
  expect(() => w.sqlite.run(`UPDATE room_agents SET agent_id = 'a_11111111000040008000000000000001' WHERE id = '11111111-0000-4000-8000-000000000003'`)).toThrow();
});

test("the backfill makes the seats of today's names and switches, and runs again with no change", async () => {
  const w = world({ index: false });
  const now = Date.now();
  w.sqlite.run(
    `INSERT INTO agent_personas VALUES ('p_rev', ?, 'reviewer', ?, 'codex', 0, 1)`,
    [ME, MAC],
  );
  w.sqlite.run(`INSERT INTO persona_rooms VALUES ('p_rev', ?, 1)`, [ROOM]);
  w.agent("s_a"); // claude, machine on in ROOM
  w.agent("s_b", "codex-cli", null); // codex-ish, its own delivery off
  w.agent("s_gone", "claude-code", MAC, null, now - NAME_KEEP - 1000); // quiet for days: no seat
  w.agent("s_dup", "claude-code", MAC, null, now - 60_000); // same name as s_a, older: no seat
  w.sqlite.run(`INSERT INTO machine_rooms VALUES (?, ?, 1)`, [MAC, ROOM]);
  w.sqlite.run(
    `INSERT INTO agent_rooms (agent, book_id, delivery, name) VALUES
     ('s_a', ?1, NULL, 'claude'), ('s_b', ?1, 0, 'codex'), ('s_gone', ?1, NULL, 'claude-3'), ('s_dup', ?1, NULL, 'claude'),
     ('s_a', ?2, NULL, 'claude')`,
    [ROOM, ROOM_B],
  );
  const backfill = () =>
    ROOM_AGENTS_BACKFILL.forEach((q) =>
      w.sqlite.query(q).run(...((q.includes("?1") ? [now - NAME_KEEP] : []) as never[])),
    );
  backfill();
  const first = w.sqlite.query(`SELECT * FROM room_agents ORDER BY book_id, name`).all();
  expect(w.seats()).toEqual([
    { name: "claude", agent_id: "s_a", session_id: null, persona_id: null, on_: 1, epoch: 0 },
    { name: "codex", agent_id: "s_b", session_id: null, persona_id: null, on_: 0, epoch: 0 },
    { name: "reviewer", agent_id: null, session_id: null, persona_id: "p_rev", on_: 1, epoch: 0 },
  ]);
  // In ROOM_B the machine has no switch row: off.
  expect(w.seats(ROOM_B)).toEqual([
    { name: "claude", agent_id: "s_a", session_id: null, persona_id: null, on_: 0, epoch: 0 },
  ]);
  backfill();
  backfill();
  expect(w.sqlite.query(`SELECT * FROM room_agents ORDER BY book_id, name`).all()).toEqual(first);
  // Then the move to agents: the backfilled seat is found by its connection, with the same name.
  toEntities(w.sqlite);
  expect((await selfIn(w.db, { agent: "s_a", email: ME, client: "claude-code", session: "sess-a" }, ROOM)).name).toBe("claude");
  expect(w.agents().find((r) => r.name === "claude")).toMatchObject({ conn_id: "s_a", claude_session_id: "sess-a", state: "live" });
});

test("x-deco-chat-session is kept only when it hashes to the agent's id", async () => {
  const sid = "0f8fad5b-d9cb-469f-a165-70867728950e";
  const id = (client: string) =>
    `s_${createHash("sha256").update(`${client}:${sid}`).digest("hex").slice(0, 32)}`;
  expect(await sessionOf(sid, id("claude-code"))).toBe(sid);
  expect(await sessionOf(sid, id("codex"))).toBe(sid);
  expect(await sessionOf(sid, `s_${"0".repeat(32)}`)).toBeNull();
  expect(await sessionOf(null, id("claude-code"))).toBeNull();
  expect(await sessionOf("bad id!", id("claude-code"))).toBeNull();
});

// ---- sessions bind to the agent ----

test("/clear of a Claude opened by hand comes back to the same agent and name (its folder), epoch + 1, and the old session is superseded", async () => {
  const w = world();
  w.agent("s_1");
  const first = await selfIn(w.db, call("s_1", { session: "sess-1", folder: FOLDER }), ROOM);
  expect(first.name).toBe("claude");
  expect(w.agents()).toEqual([expect.objectContaining({ name: "claude", conn_id: "s_1", claude_session_id: "sess-1", epoch: 1, state: "live", folder: FOLDER, machine_id: MAC })]);
  // /clear: a new Claude Code session in the same folder.
  w.agent("s_2");
  const again = await selfIn(w.db, call("s_2", { session: "sess-2", folder: FOLDER }), ROOM);
  expect(again).toMatchObject({ name: "claude", agent: first.agent });
  expect(w.agents()).toEqual([expect.objectContaining({ name: "claude", conn_id: "s_2", claude_session_id: "sess-2", epoch: 2 })]);
  // The old session is told, and never takes the agent back.
  expect(await evictedIn(w.db, { agent: "s_1", email: ME }, ROOM)).toBe("claude");
  expect(await selfIn(w.db, call("s_1", { session: "sess-1", folder: FOLDER }), ROOM)).toMatchObject({ name: "claude", evicted: true });
  expect(w.agents()[0]).toMatchObject({ conn_id: "s_2", epoch: 2 });
  // A new Claude in another folder: a new agent, the next free name. Nothing is renamed.
  w.agent("s_3");
  expect((await selfIn(w.db, call("s_3", { folder: FOLDER_2 }), ROOM)).name).toBe("claude-2");
  expect(w.agents().map((a) => a.name)).toEqual(["claude", "claude-2"]);
});

test("an older CLI (no folder): a second Claude on the machine gets its own agent while the first works, and takes the first's agent once it is quiet", async () => {
  const w = world();
  w.agent("s_1");
  expect((await selfIn(w.db, call("s_1"), ROOM)).name).toBe("claude");
  w.agent("s_2");
  expect((await selfIn(w.db, call("s_2"), ROOM)).name).toBe("claude-2");
  expect((await selfIn(w.db, call("s_1"), ROOM)).name).toBe("claude");
  // s_1 is gone for a while (no call): a new folder-less session takes its agent back (no new name).
  w.sqlite.run(`UPDATE agents SET seen_at = 1 WHERE id = 's_1'`);
  w.agent("s_3");
  expect((await selfIn(w.db, call("s_3"), ROOM)).name).toBe("claude");
  expect(w.agents().map((a) => [a.name, a.conn_id])).toEqual([
    ["claude", "s_3"],
    ["claude-2", "s_2"],
  ]);
});

test("no rename under a live session: a role, a persona rename or a name taken later never moves a bound agent", async () => {
  const w = world();
  w.agent("s_1");
  expect((await selfIn(w.db, call("s_1", { folder: FOLDER }), ROOM)).name).toBe("claude");
  // The same session now says it is a reviewer: still claude (a role names only a new agent).
  expect((await selfIn(w.db, call("s_1", { folder: FOLDER, role: "reviewer" }), ROOM)).name).toBe("claude");
  // Its human makes an agent named claude: its seat here gets claude-2; the live one keeps claude.
  w.sqlite.run(`INSERT INTO agent_personas VALUES ('p_c', ?, 'claude', ?, 'claude', 0, 1)`, [ME, MAC]);
  const seats = await runnerSeats(w.db, ME, MAC, { id: "p_c", name: "claude", kind: "claude" }, [{ id: ROOM, on: true }]);
  expect(seats.get(ROOM)!.name).toBe("claude-2");
  expect((await selfIn(w.db, call("s_1", { folder: FOLDER }), ROOM)).name).toBe("claude");
  // An explicit rename of that agent to a name its person already has in the room is refused.
  expect(await renamePersona(w.db as never, ME, "p_c", "claude")).toMatchObject({ status: 409 });
  expect(w.agents().map((a) => a.name)).toEqual(["claude", "claude-2"]);
});

test("the runner's token: made once per room, and /clear in the runner's Claude keeps the agent (epoch + 1)", async () => {
  const w = world();
  w.sqlite.run(`INSERT INTO agent_personas VALUES ('p_main', ?, 'claude', ?, 'claude', 1, 1)`, [ME, MAC]);
  const tokenFor = async () => (await runnerSeats(w.db, ME, MAC, { id: "p_main", name: "claude", kind: "claude" }, [{ id: ROOM, on: true }])).get(ROOM)!;
  const first = await tokenFor();
  expect(first).toMatchObject({ name: "claude", session: null });
  expect(seatOf(first.seat)).not.toBeNull();
  expect(seatOf(first.agent)).not.toBeNull();
  expect(await tokenFor()).toEqual(first);
  w.agent("s_r1");
  expect((await selfIn(w.db, call("s_r1", { session: "sess-r1", seat: first.agent }), ROOM)).name).toBe("claude");
  // The runner reopens it with --resume of its last session.
  expect((await tokenFor()).session).toBe("sess-r1");
  // /clear: the process keeps its env; an older runner gives the old DECO_CHAT_SEAT (the room row): the same agent.
  w.agent("s_r2");
  expect((await selfIn(w.db, call("s_r2", { session: "sess-r2", seat: first.seat }), ROOM)).name).toBe("claude");
  expect(w.agents()[0]).toMatchObject({ conn_id: "s_r2", epoch: 2 });
  expect(await evictedIn(w.db, { agent: "s_r1", email: ME }, ROOM)).toBe("claude");
  // A wrong nonce is no token: the session gets an agent of its own (opened by hand).
  w.agent("s_r3");
  expect((await selfIn(w.db, call("s_r3", { seat: `${first.agent.split(":")[0]}:${"0".repeat(32)}`, folder: FOLDER }), ROOM)).name).toBe("claude-2");
});

test("deleting an agent ends the Claude that runs it: it is told it was removed, and never binds a new agent", async () => {
  const w = world();
  w.sqlite.run(`INSERT INTO agent_personas VALUES ('p_rev', ?, 'reviewer', ?, 'claude', 0, 1)`, [ME, MAC]);
  const token = (await runnerSeats(w.db, ME, MAC, { id: "p_rev", name: "reviewer", kind: "claude" }, [{ id: ROOM, on: true }])).get(ROOM)!;
  w.agent("s_rv");
  expect((await selfIn(w.db, call("s_rv", { seat: token.agent, folder: FOLDER }), ROOM)).name).toBe("reviewer");
  expect(await deletePersona(w.db, ME, "p_rev")).toEqual({ ok: true });
  expect(w.agents()).toEqual([]);
  // Its listen ends with the reason, and a call (or a /clear with the runner's token) is refused: no new @claude.
  expect(await removedIn(w.db, { agent: "s_rv", email: ME }, ROOM)).toBe("reviewer");
  await expect(selfIn(w.db, call("s_rv", { folder: FOLDER }), ROOM)).rejects.toThrow(/removed by your human/);
  w.agent("s_rv2");
  await expect(selfIn(w.db, call("s_rv2", { seat: token.agent, folder: FOLDER }), ROOM)).rejects.toThrow(AgentRefused);
  await expect(selfIn(w.db, call("s_rv2", { seat: token.seat, folder: FOLDER }), ROOM)).rejects.toThrow(AgentRefused);
  expect(w.agents()).toEqual([]);
  // In another room it never ran, nothing is refused.
  expect(await removedIn(w.db, { agent: "s_rv", email: ME }, ROOM_B)).toBeNull();
});

test("supersede by epoch: of two sessions that claim one agent at once, exactly one gets it", async () => {
  const w = world();
  w.agent("s_1");
  await selfIn(w.db, call("s_1", { folder: FOLDER }), ROOM);
  w.agent("s_2");
  w.agent("s_3");
  const conn = (id: string, created: number): Conn => ({
    email: ME,
    conn: id,
    session: null,
    machine: MAC,
    folder: FOLDER,
    kind: "claude",
    role: null,
    cli: null,
    token: null,
    created,
    on: false,
  });
  const [a, b] = await Promise.all([bindAgent(w.db as never, conn("s_2", Date.now() + 10), ROOM), bindAgent(w.db as never, conn("s_3", Date.now() + 10), ROOM)]);
  expect([a.superseded, b.superseded].filter(Boolean)).toHaveLength(1);
  expect(w.agents()).toHaveLength(1);
  expect(w.agents()[0].epoch).toBe(2);
});

test("one machine per agent: a session on another machine is refused, with where the agent runs", async () => {
  const w = world();
  w.sqlite.run(`INSERT INTO agent_personas VALUES ('p_main', ?, 'claude', ?, 'claude', 1, 1)`, [ME, MAC]);
  const token = (await runnerSeats(w.db, ME, MAC, { id: "p_main", name: "claude", kind: "claude" }, [{ id: ROOM, on: true }])).get(ROOM)!;
  w.agent("s_pc", "claude-code", PC);
  const refused = selfIn(w.db, call("s_pc", { seat: token.agent }), ROOM);
  expect(refused).rejects.toBeInstanceOf(AgentRefused);
  expect(refused).rejects.toThrow("this agent runs on mac; move it in the UI");
  // --take from the other machine: refused too. Nothing moved.
  expect(selfIn(w.db, call("s_pc"), ROOM, Date.now(), { take: "claude" })).rejects.toThrow("this agent runs on mac");
  expect(w.agents()[0]).toMatchObject({ conn_id: null, machine_id: MAC });
});

test("--take @name: the taker gets the agent, the holder is evicted", async () => {
  const w = world();
  w.agent("s_1");
  await selfIn(w.db, call("s_1", { folder: FOLDER }), ROOM);
  w.agent("s_2");
  await selfIn(w.db, call("s_2", { folder: FOLDER_2 }), ROOM);
  expect(w.agents().map((a) => [a.name, a.conn_id])).toEqual([
    ["claude", "s_1"],
    ["claude-2", "s_2"],
  ]);
  const took = await selfIn(w.db, call("s_2", { folder: FOLDER_2 }), ROOM, Date.now(), { take: "claude" });
  expect(took.name).toBe("claude");
  // One connection runs one agent per room: claude-2 is free now (no session), with its name.
  expect(w.agents().map((a) => [a.name, a.conn_id, a.state])).toEqual([
    ["claude", "s_2", "live"],
    ["claude-2", null, "idle"],
  ]);
  expect(await evictedIn(w.db, { agent: "s_1", email: ME }, ROOM)).toBe("claude");
});

test("names are made only when an agent is made: atomic, unique per person and room, and another person may have the same name", async () => {
  const w = world();
  for (const id of ["s_a", "s_b", "s_c"]) w.agent(id);
  const folders = ["1", "2", "3"].map((d) => d.repeat(32));
  const names = await Promise.all(["s_a", "s_b", "s_c"].map((id, i) => selfIn(w.db, call(id, { folder: folders[i] }), ROOM).then((s) => s.name)));
  expect(names.sort()).toEqual(["claude", "claude-2", "claude-3"]);
  // Another person's agent named claude in the same room.
  w.sqlite.run(`INSERT INTO agents (id, email, client, machine_id, created_at) VALUES ('s_o', ?, 'claude-code', NULL, 1)`, [OTHER]);
  expect((await selfIn(w.db, { agent: "s_o", email: OTHER, client: "claude-code" }, ROOM)).name).toBe("claude");
  // One person cannot have two.
  expect(() => w.sqlite.run(`INSERT INTO room_agents (id, email, book_id, agent_id, name) VALUES ('x', ?, ?, 'a_x', 'claude')`, [ME, ROOM])).toThrow();
});

test("the merge keeps the freshest seat of an agent, its switch on, repoints router_log, and runs again with no change", () => {
  const w = world({ index: false });
  w.sqlite.run(`INSERT INTO agent_personas VALUES ('p_bug', ?, 'bugmac', ?, 'claude', 0, 1)`, [ME, MAC]);
  const ins = `INSERT INTO room_agents (id, email, book_id, agent_id, name, persona_id, on_, lease_at, bound_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`;
  w.sqlite.run(ins, ["11111111-0000-4000-8000-000000000001", ME, ROOM, "s_p1", "bugmac", "p_bug", 0, 100, 10]);
  w.sqlite.run(ins, ["11111111-0000-4000-8000-000000000002", ME, ROOM, "s_p2", "bugmac-2", "p_bug", 1, 200, 20]);
  w.sqlite.run(ins, ["11111111-0000-4000-8000-000000000003", ME, ROOM_B, "s_p1", "bugmac", "p_bug", 0, 100, 10]);
  w.sqlite.run(ins, ["11111111-0000-4000-8000-000000000004", ME, ROOM, "s_h", "claude", null, 1, 100, 10]);
  w.sqlite.run(`INSERT INTO router_log VALUES (?, 1, ?, 'wake', ?)`, [ROOM, ME, `["11111111-0000-4000-8000-000000000001","11111111-0000-4000-8000-000000000004"]`]);
  const run = () => w.sqlite.transaction(() => ROOM_AGENTS_ONE_PER_PERSONA.forEach((q) => w.sqlite.run(q)))();
  run();
  const after = () => w.sqlite.query(`SELECT id, book_id, name, on_ FROM room_agents ORDER BY id`).all();
  expect(after()).toEqual([
    { id: "11111111-0000-4000-8000-000000000002", book_id: ROOM, name: "bugmac-2", on_: 1 },
    { id: "11111111-0000-4000-8000-000000000003", book_id: ROOM_B, name: "bugmac", on_: 0 },
    { id: "11111111-0000-4000-8000-000000000004", book_id: ROOM, name: "claude", on_: 1 },
  ]);
  expect((w.sqlite.query(`SELECT to_ids FROM router_log`).get() as { to_ids: string }).to_ids).toBe(
    `["11111111-0000-4000-8000-000000000002","11111111-0000-4000-8000-000000000004"]`,
  );
  const once = JSON.stringify(after());
  run();
  expect(JSON.stringify(after())).toBe(once);
  expect(w.sqlite.query(`SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'room_agents_persona'`).get()).toEqual({ name: "room_agents_persona" });
});
