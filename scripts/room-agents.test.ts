// Agents (src/agentEntity.ts, owner Dec 2026): one entity = one agent, one room row per agent, and a session binds
// it. The tests: the one-time move of every seat to an agent (idempotent, nothing deleted), /clear and a new Claude in
// the same folder come back to the same agent and name, a new session supersedes the live one by epoch, no session
// renames an agent, a session on another machine is refused, names are made only when an agent is made (atomic,
// unique per person and room), the runner's launch token, and a session with no agent of its own is not linked (no
// agent, no name: the backend is authoritative, Gimenes Dec 2026). D1 is a bun:sqlite stand-in; a batch is one transaction, as
// in D1.
import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { expect, mock, test } from "bun:test";
import { AgentRefused, bindAgent, createRoomAgent, evictedIn, removedIn, type Conn } from "../src/agentEntity";
import { addAgent, removeAgent, renameAgent } from "../src/agentAdmin";
import { offIn } from "../src/delivery";
import { seatSwitch } from "../src/seatSwitch";
import { desiredFor } from "../src/desiredState";
import { ROOM_AGENTS_SCHEMA, seatOf, sessionOf } from "../src/roomAgents";
import { NAME_KEEP } from "../shared/agentNames";
import { entityColumns } from "./agentEntityFixture";

// src/agentNames.ts reads LISTEN_FRESH from src/person.ts, which imports the Workers runtime.
mock.module("cloudflare:workers", () => ({
  DurableObject: class {},
  WorkerEntrypoint: class {},
  env: {},
}));
const { lastRead, READ_UPSERT, renamedSince, selfIn } = await import("../src/agentNames");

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

function world() {
  const sqlite = new Database(":memory:");
  for (const q of [
    `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, role TEXT, machine_id TEXT, persona_id TEXT, listening_at INTEGER, listen_room TEXT, seen_at INTEGER, created_at INTEGER)`,
    `CREATE TABLE members (book_id TEXT, email TEXT, claude_on INTEGER, archived_at INTEGER, PRIMARY KEY (book_id, email))`,
    // The names the collision checks read (src/refsNames.ts): members and their @handle.
    `CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, handle TEXT)`,
    `CREATE TABLE machines (id TEXT PRIMARY KEY, email TEXT, name TEXT, kind TEXT, seen_at INTEGER, created_at INTEGER, kinds TEXT)`,
    `CREATE TABLE machine_rooms (machine_id TEXT, book_id TEXT, on_ INTEGER, PRIMARY KEY (machine_id, book_id))`,
    `CREATE TABLE agent_rooms (agent TEXT, book_id TEXT, delivery INTEGER, name TEXT, PRIMARY KEY (agent, book_id))`,
    `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT)`,
    `CREATE TABLE router_log (book_id TEXT, msg_id INTEGER, email TEXT, decision TEXT, to_ids TEXT, PRIMARY KEY (book_id, msg_id, email))`,
    ...ROOM_AGENTS_SCHEMA,
  ])
    sqlite.run(q);
  entityColumns(sqlite);
  sqlite.run(`INSERT INTO members (book_id, email, claude_on) VALUES (?, ?, 1), (?, ?, NULL), (?, ?, 1)`, [ROOM, ME, ROOM_B, ME, ROOM, OTHER]);
  sqlite.run(`INSERT INTO machines VALUES (?, ?, 'mac', 'herdr', 1, 1, NULL), (?, ?, 'pc', 'herdr', 1, 1, NULL)`, [MAC, ME, PC, ME]);
  sqlite.run(`INSERT INTO books VALUES (?, 'A'), (?, 'B')`, [ROOM, ROOM_B]);
  /** A connection (one Claude session), made now: what binds after it is newer (the clock moves on first). */
  const agent = (id: string, client = "claude-code", machine: string | null = MAC, seen = Date.now()) => {
    const at = Date.now();
    sqlite.run(`INSERT INTO agents (id, email, client, machine_id, seen_at, created_at) VALUES (?, ?, ?, ?, ?, ?)`, [id, ME, client, machine, seen, at]);
    while (Date.now() <= at + 1);
  };
  const seats = (book = ROOM) =>
    sqlite.query(`SELECT name, agent_id, session_id, on_, epoch FROM room_agents WHERE book_id = ? AND removed_at IS NULL ORDER BY name`).all(book) as {
      name: string;
      agent_id: string | null;
      session_id: string | null;
      on_: number;
      epoch: number;
    }[];
  const agents = (book = ROOM) =>
    sqlite
      .query(
        `SELECT ra.name, e.id, e.conn_id, e.claude_session_id, e.epoch, e.state, e.folder, e.machine_id FROM room_agents ra JOIN agents e ON e.id = ra.agent_id WHERE ra.book_id = ? AND ra.removed_at IS NULL ORDER BY ra.name`,
      )
      .all(book) as { name: string; id: string; conn_id: string | null; claude_session_id: string | null; epoch: number; state: string; folder: string | null; machine_id: string | null }[];
  return { sqlite, db: d1(sqlite), agent, seats, agents };
}

/** An agent added in the app for `machine` (its runner opens it), and its launch token from the desired list. */
async function runnerAgent(w: ReturnType<typeof world>, name: string, machine = MAC) {
  const made = await addAgent(w.db as never, ME, { book: ROOM, machine, kind: "claude", name });
  if ("error" in made) throw new Error(made.error);
  const d = (await desiredFor(w.db as never, ME, machine)).find((x) => x.agent_id === made.id)!;
  return { id: made.id, token: d.token, session: d.session };
}

/** An agent of a Claude opened by hand in `folder` on `machine` (made before sessions stopped getting agents, or by
 *  its human in the app): sessions in that folder bind it. */
async function handAgent(w: ReturnType<typeof world>, name: string, folder: string | null, machine = MAC) {
  const made = await createRoomAgent(w.db as never, { email: ME, book: ROOM, name, kind: "claude", machine, folder, on: true, exact: true });
  if (!made) throw new Error(`no agent ${name}`);
  return made;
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
  await handAgent(w, "claude", FOLDER);
  w.agent("s_1");
  const first = (await selfIn(w.db, call("s_1", { session: "sess-1", folder: FOLDER }), ROOM))!;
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
  // A new Claude in another folder: not linked (no agent, no name). Nothing is made or renamed.
  w.agent("s_3");
  expect(await selfIn(w.db, call("s_3", { folder: FOLDER_2 }), ROOM)).toBeNull();
  expect(w.agents().map((a) => a.name)).toEqual(["claude"]);
});

test("an older CLI (no folder): a second Claude on the machine is not linked while the first works, and takes the first's agent once it is quiet", async () => {
  const w = world();
  await handAgent(w, "claude", null);
  w.agent("s_1");
  expect((await selfIn(w.db, call("s_1"), ROOM))?.name).toBe("claude");
  w.agent("s_2");
  expect(await selfIn(w.db, call("s_2"), ROOM)).toBeNull();
  expect((await selfIn(w.db, call("s_1"), ROOM))?.name).toBe("claude");
  // s_1 is gone for a while (no call): a new folder-less session takes its agent back (no new name).
  w.sqlite.run(`UPDATE agents SET seen_at = 1 WHERE id = 's_1'`);
  w.agent("s_3");
  expect((await selfIn(w.db, call("s_3"), ROOM))?.name).toBe("claude");
  expect(w.agents().map((a) => [a.name, a.conn_id])).toEqual([["claude", "s_3"]]);
});

test("no rename under a live session: a role or a name taken later never moves a bound agent", async () => {
  const w = world();
  await handAgent(w, "claude", FOLDER);
  w.agent("s_1");
  expect((await selfIn(w.db, call("s_1", { folder: FOLDER }), ROOM))?.name).toBe("claude");
  // The same session now says it is a reviewer: still claude (a role names only a new agent).
  expect((await selfIn(w.db, call("s_1", { folder: FOLDER, role: "reviewer" }), ROOM))?.name).toBe("claude");
  // Its human adds an agent: it gets the next free name; the live one keeps claude.
  const r = await runnerAgent(w, "claude-2");
  expect((await selfIn(w.db, call("s_1", { folder: FOLDER }), ROOM))?.name).toBe("claude");
  // An explicit rename of that agent to a name its person already has in the room is refused.
  expect(await renameAgent(w.db as never, ME, ROOM, r.id, "claude")).toMatchObject({ status: 409 });
  expect(w.agents().map((a) => a.name)).toEqual(["claude", "claude-2"]);
});

test("the runner's token: /clear in the runner's Claude keeps the agent (epoch + 1), and the desired list resumes its session", async () => {
  const w = world();
  const first = await runnerAgent(w, "claude");
  expect(first.session).toBeNull();
  w.agent("s_r1");
  expect((await selfIn(w.db, call("s_r1", { session: "sess-r1", seat: first.token }), ROOM))?.name).toBe("claude");
  // The runner reopens it with --resume of its last session.
  expect((await desiredFor(w.db as never, ME, MAC))[0].session).toBe("sess-r1");
  // /clear: the process keeps its env (the same token): the same agent.
  w.agent("s_r2");
  expect((await selfIn(w.db, call("s_r2", { session: "sess-r2", seat: first.token }), ROOM))?.name).toBe("claude");
  expect(w.agents()[0]).toMatchObject({ conn_id: "s_r2", epoch: 2 });
  expect(await evictedIn(w.db, { agent: "s_r1", email: ME }, ROOM)).toBe("claude");
  // A wrong nonce is refused with the reason: never an agent of its own.
  w.agent("s_r3");
  await expect(selfIn(w.db, call("s_r3", { seat: `${first.id}:${"0".repeat(32)}`, folder: FOLDER }), ROOM)).rejects.toThrow(AgentRefused);
  expect(w.agents().map((a) => a.name)).toEqual(["claude"]);
});

test("deleting an agent ends the Claude that runs it: it is told it was removed, and never binds a new agent", async () => {
  const w = world();
  const token = await runnerAgent(w, "reviewer");
  w.agent("s_rv");
  expect((await selfIn(w.db, call("s_rv", { seat: token.token, folder: FOLDER }), ROOM))?.name).toBe("reviewer");
  expect(await removeAgent(w.db as never, ME, ROOM, token.id)).toEqual({ ok: true });
  expect(w.agents()).toEqual([]);
  // Soft delete (refs plan PR 4b): the room row stays, removed and off, with its name.
  expect(w.sqlite.query(`SELECT name, on_, removed_at IS NOT NULL AS removed FROM room_agents WHERE agent_id = ?`).get(token.id)).toEqual({ name: "reviewer", on_: 0, removed: 1 });
  // Its listen ends with the reason, and a call (or a /clear with the runner's token) is refused: no new @claude.
  expect(await removedIn(w.db, { agent: "s_rv", email: ME }, ROOM)).toBe("reviewer");
  await expect(selfIn(w.db, call("s_rv", { folder: FOLDER }), ROOM)).rejects.toThrow(/removed by your human/);
  w.agent("s_rv2");
  await expect(selfIn(w.db, call("s_rv2", { seat: token.token, folder: FOLDER }), ROOM)).rejects.toThrow(AgentRefused);
  expect(w.agents()).toEqual([]);
  // In another room it never ran, nothing is refused.
  expect(await removedIn(w.db, { agent: "s_rv", email: ME }, ROOM_B)).toBeNull();
  // Its name is free again (the partial unique index): a new agent may take it, and the old session stays refused.
  const again = await runnerAgent(w, "reviewer");
  expect(again.id).not.toBe(token.id);
  expect(w.agents().map((a) => a.name)).toEqual(["reviewer"]);
  expect(await removedIn(w.db, { agent: "s_rv", email: ME }, ROOM)).toBe("reviewer");
});

test("supersede by epoch: of two sessions that claim one agent at once, exactly one gets it", async () => {
  const w = world();
  await handAgent(w, "claude", FOLDER);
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
  expect([a?.superseded, b?.superseded].filter(Boolean)).toHaveLength(1);
  expect(w.agents()).toHaveLength(1);
  expect(w.agents()[0].epoch).toBe(2);
});

test("one machine per agent: a session on another machine is refused, with where the agent runs", async () => {
  const w = world();
  const token = await runnerAgent(w, "claude");
  w.agent("s_pc", "claude-code", PC);
  const refused = selfIn(w.db, call("s_pc", { seat: token.token }), ROOM);
  expect(refused).rejects.toBeInstanceOf(AgentRefused);
  expect(refused).rejects.toThrow("this agent runs on mac; move it in the UI");
  // --take from the other machine: refused too. Nothing moved.
  expect(selfIn(w.db, call("s_pc"), ROOM, Date.now(), { take: "claude" })).rejects.toThrow("this agent runs on mac");
  expect(w.agents()[0]).toMatchObject({ conn_id: null, machine_id: MAC });
});

test("--take @name: the taker gets the agent, the holder is evicted", async () => {
  const w = world();
  await handAgent(w, "claude", FOLDER);
  await handAgent(w, "claude-2", FOLDER_2);
  w.agent("s_1");
  await selfIn(w.db, call("s_1", { folder: FOLDER }), ROOM);
  w.agent("s_2");
  await selfIn(w.db, call("s_2", { folder: FOLDER_2 }), ROOM);
  expect(w.agents().map((a) => [a.name, a.conn_id])).toEqual([
    ["claude", "s_1"],
    ["claude-2", "s_2"],
  ]);
  const took = await selfIn(w.db, call("s_2", { folder: FOLDER_2 }), ROOM, Date.now(), { take: "claude" });
  expect(took?.name).toBe("claude");
  // One connection runs one agent per room: claude-2 is free now (no session), with its name.
  expect(w.agents().map((a) => [a.name, a.conn_id, a.state])).toEqual([
    ["claude", "s_2", "live"],
    ["claude-2", null, "idle"],
  ]);
  expect(await evictedIn(w.db, { agent: "s_1", email: ME }, ROOM)).toBe("claude");
});

test("names are made only when an agent is made: atomic, unique per person and room, and another person may have the same name", async () => {
  const w = world();
  const names = await Promise.all([0, 1, 2].map(() => createRoomAgent(w.db as never, { email: ME, book: ROOM, name: "claude", kind: "claude", machine: MAC, on: true }).then((a) => a?.name)));
  expect(names.sort()).toEqual(["claude", "claude-2", "claude-3"]);
  // Another person's agent named claude in the same room.
  const theirs = await createRoomAgent(w.db as never, { email: OTHER, book: ROOM, name: "claude", kind: "claude", machine: null, on: true });
  expect(theirs?.name).toBe("claude");
  // One person cannot have two.
  expect(() => w.sqlite.run(`INSERT INTO room_agents (id, email, book_id, agent_id, name) VALUES ('x', ?, ?, 'a_x', 'claude')`, [ME, ROOM])).toThrow();
});


test("a session with no agent of its own is not linked: no agent, no name, no matter which room tool it calls (room f94aedb83899, Dec 2026)", async () => {
  const w = world();
  // Its human adds @bugmac in the app for this machine (the runner opens it with its token).
  const bugmac = await runnerAgent(w, "bugmac");
  // A Claude opened by hand on the same machine (the SessionStart hook of a repo with .deco-chat), and one in another
  // folder that only posts here: neither gets an agent or a name (before: @claude and @claude-2 appeared).
  w.agent("s_hand");
  expect(await selfIn(w.db, call("s_hand", { session: "sess-hand", folder: FOLDER }), ROOM)).toBeNull();
  w.agent("s_post");
  expect(await selfIn(w.db, call("s_post", { session: "sess-post", folder: FOLDER_2 }), ROOM)).toBeNull();
  w.agent("s_old");
  expect(await selfIn(w.db, call("s_old"), ROOM)).toBeNull();
  expect(w.agents().map((a) => [a.name, a.conn_id])).toEqual([["bugmac", null]]);
  // The runner's Claude binds @bugmac with its token.
  w.agent("s_run");
  expect((await selfIn(w.db, call("s_run", { seat: bugmac.token }), ROOM))?.name).toBe("bugmac");
  // A hand-opened session links only by an explicit --take of an agent the room lists; a name it does not list is no agent.
  expect(await selfIn(w.db, call("s_hand", { folder: FOLDER }), ROOM, Date.now(), { take: "claude" })).toBeNull();
  expect((await selfIn(w.db, call("s_hand", { folder: FOLDER }), ROOM, Date.now(), { take: "bugmac" }))?.name).toBe("bugmac");
  expect(w.agents().map((a) => [a.name, a.conn_id])).toEqual([["bugmac", "s_hand"]]);
});

// Gimenes #9182: a session is told once that its agent was renamed (read_room's you_are.renamed_from, and the listen).
test("rename: the session's next read says the old name once, then nothing", async () => {
  const w = world();
  w.sqlite.run(`CREATE TABLE agent_reads (agent TEXT, book_id TEXT, email TEXT, last_id INTEGER, delivered_id INTEGER, PRIMARY KEY (agent, book_id))`);
  w.sqlite.run(`ALTER TABLE agent_reads ADD COLUMN name_seen TEXT`);
  const made = await handAgent(w, "claude-2", FOLDER);
  w.agent("s_1");
  // What src/agent.ts read_room does: the old name it saw, then the cursor and the name it read now.
  const readRoom = async () => {
    const self = (await selfIn(w.db, call("s_1", { folder: FOLDER }), ROOM))!;
    const was = renamedSince((await lastRead(w.db, "s_1", ROOM))?.name_seen, self.name);
    await w.db.prepare(READ_UPSERT).bind("s_1", ROOM, ME, 1, 1, self.name).run();
    return { name: self.name, was };
  };
  // The first read has nothing to tell.
  expect(await readRoom()).toEqual({ name: "claude-2", was: undefined });
  expect(await renameAgent(w.db as never, ME, ROOM, made.id, "claude")).toEqual({ ok: true, name: "claude" });
  // The listen's check sees the rename before the read.
  expect(renamedSince((await lastRead(w.db, "s_1", ROOM))?.name_seen, "claude")).toBe("claude-2");
  expect(await readRoom()).toEqual({ name: "claude", was: "claude-2" });
  expect(await readRoom()).toEqual({ name: "claude", was: undefined });
  // A read with no agent (null) keeps the last name.
  await w.db.prepare(READ_UPSERT).bind("s_1", ROOM, ME, 1, 1, null).run();
  expect((await lastRead(w.db, "s_1", ROOM))?.name_seen).toBe("claude");
  // Renamed and renamed back before a read: nothing to tell.
  await renameAgent(w.db as never, ME, ROOM, made.id, "boss");
  await renameAgent(w.db as never, ME, ROOM, made.id, "claude");
  expect(await readRoom()).toEqual({ name: "claude", was: undefined });
});

// A server agent: the person's own MCP grant used by their own service, with no machine and no runner (room
// 7da3365314b1, Dec 2026). No switch of the app reaches it, and switch_claude only flips seats that a runner opens or
// whose session lives, so every room tool said "off". switch_claude now turns on its own agent (src/agent.ts).
test("a session with no machine switches its own agent on and off with switch_claude, and only its own", async () => {
  const w = world();
  // What src/agent.ts switch_claude does for a session with no machine and no runner token.
  const switchClaude = async (conn: string, on: boolean, book = ROOM) => {
    await seatSwitch.mine(w.db as never, ME, book, on);
    if (on && (await offIn(w.db as never, conn, book))) {
      await selfIn(w.db, { ...call(conn), client: "autonomous-support" }, book);
      await seatSwitch.server(w.db as never, ME, conn, book);
    }
  };
  w.agent("s_srv", "autonomous-support", null);
  expect(await offIn(w.db as never, "s_srv", ROOM)).toEqual({ name: null });
  // The person's "Ligar Claude" alone: no computer ran a runner, so nothing turns on.
  await seatSwitch.mine(w.db as never, ME, ROOM, true);
  expect(await offIn(w.db as never, "s_srv", ROOM)).toEqual({ name: null });
  // switch_claude on: its own agent, bound to this session, on. The room tools stop saying "off".
  await switchClaude("s_srv", true);
  expect(await offIn(w.db as never, "s_srv", ROOM)).toBeNull();
  expect(w.agents().map((a) => [a.name, a.conn_id, a.state, a.machine_id])).toEqual([["claude", "s_srv", "live", null]]);
  expect(w.sqlite.query(`SELECT on_ FROM room_agents WHERE book_id = ?`).all(ROOM)).toEqual([{ on_: 1 }]);
  expect((await selfIn(w.db, call("s_srv"), ROOM))?.name).toBe("claude");
  // Again: the same agent, no second one.
  await switchClaude("s_srv", true);
  expect(w.agents().map((a) => a.name)).toEqual(["claude"]);
  // Off, then on again (its session lives, so the switch may turn it on).
  await switchClaude("s_srv", false);
  expect(await offIn(w.db as never, "s_srv", ROOM)).toEqual({ name: "claude" });
  await switchClaude("s_srv", true);
  expect(await offIn(w.db as never, "s_srv", ROOM)).toBeNull();
  // The server turned it off because it did not listen (src/switchSettle.ts): switch_claude brings it back.
  w.sqlite.run(`UPDATE room_agents SET on_ = 0, off_reason = 'session', off_at = 1 WHERE book_id = ?`, [ROOM]);
  w.sqlite.run(`UPDATE agents SET state = 'ended', end_reason = 'quiet' WHERE conn_id = 's_srv'`);
  expect(await offIn(w.db as never, "s_srv", ROOM)).toEqual({ name: "claude" });
  await switchClaude("s_srv", true);
  expect(await offIn(w.db as never, "s_srv", ROOM)).toBeNull();
  expect(w.agents().map((a) => [a.name, a.state])).toEqual([["claude", "live"]]);
  // A new MCP session of the same service follows that agent (src/delivery.ts seatOn: a seat of its kind with no machine).
  w.agent("s_srv2", "autonomous-support", null);
  expect(await offIn(w.db as never, "s_srv2", ROOM)).toBeNull();
  // Not for a session on a machine, not for another person's session, not for an agent id.
  w.agent("s_mac");
  expect(await seatSwitch.server(w.db as never, ME, "s_mac", ROOM_B)).toBe(false);
  w.sqlite.run(`INSERT INTO agents (id, email, client, machine_id, seen_at, created_at) VALUES ('s_theirs', ?, 'claude-code', NULL, 1, 1)`, [OTHER]);
  expect(await seatSwitch.server(w.db as never, ME, "s_theirs", ROOM)).toBe(false);
  expect(await seatSwitch.server(w.db as never, ME, w.agents()[0].id, ROOM_B)).toBe(false);
  expect(w.agents(ROOM_B)).toEqual([]);
  expect(w.agents().map((a) => a.name)).toEqual(["claude"]);
});
