import { roomListenAt } from "../src/agentEntity";
// The server side of the desired state (owner, Dec 2026): the desired list of each machine (src/desiredState.ts), the
// launch token that binds an agent (src/agentEntity.ts), the runner's report (the opening stages), and rename and
// delete of an agent in the app (src/agentAdmin.ts), while it runs and while its machine is offline. D1 is a bun:sqlite
// stand-in; a batch is one transaction, as in D1.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { addAgent, removeAgent, renameAgent, setAgentAvatar } from "../src/agentAdmin";
import { AgentRefused, createRoomAgent, removedIn } from "../src/agentEntity";
import { offIn } from "../src/delivery";
import { KILL_RETRY, KILL_WINDOW, applyRunnerReport, desiredFor, desiredFromRows, killFor, kills, parseReport, reconciles } from "../src/desiredState";
import { ROOM_AGENTS_SCHEMA, seatOf } from "../src/roomAgents";
import { seatSwitch } from "../src/seatSwitch";
import { settleSwitches } from "../src/switchSettle";
import { applyLiveSessions, markMachineDown } from "../src/agentPresence";
import { BOOT_HOLD, STAGE_WAIT } from "../shared/agentStage";
import { entityColumns } from "./agentEntityFixture";

mock.module("cloudflare:workers", () => ({ DurableObject: class {}, WorkerEntrypoint: class {}, env: {} }));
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

function world() {
  const sqlite = new Database(":memory:");
  for (const q of [
    `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, role TEXT, machine_id TEXT, persona_id TEXT, listening_at INTEGER, listen_room TEXT, seen_at INTEGER, created_at INTEGER)`,
    `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT, archived_at INTEGER, archived_by TEXT)`,
    `CREATE TABLE members (book_id TEXT, email TEXT, claude_on INTEGER, archived_at INTEGER, PRIMARY KEY (book_id, email))`,
    // The names the collision checks read (src/refsNames.ts): members and their @handle.
    `CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, handle TEXT)`,
    `CREATE TABLE machines (id TEXT PRIMARY KEY, email TEXT, name TEXT, kind TEXT, kinds TEXT, seen_at INTEGER, created_at INTEGER, runner_acks INTEGER, runner_v TEXT, usage TEXT)`,
    `CREATE TABLE router_log (book_id TEXT, msg_id INTEGER, email TEXT, decision TEXT, to_ids TEXT, PRIMARY KEY (book_id, msg_id, email))`,
    // track() (src/track.ts): the agent_off, agent_session_end and runner_agent events.
    `CREATE TABLE events (id INTEGER PRIMARY KEY, name TEXT NOT NULL, path TEXT, visitor TEXT, country TEXT, user TEXT, dims TEXT, ts INTEGER NOT NULL)`,
    ...ROOM_AGENTS_SCHEMA,
  ])
    sqlite.run(q);
  entityColumns(sqlite);
  sqlite.run(`INSERT INTO books (id, title) VALUES (?, 'Room A'), (?, 'Room B')`, [ROOM, ROOM_B]);
  sqlite.run(`INSERT INTO members (book_id, email, claude_on) VALUES (?, ?, 1), (?, ?, 1), (?, ?, 1)`, [ROOM, ME, ROOM_B, ME, ROOM, OTHER]);
  sqlite.run(`INSERT INTO machines (id, email, name, kind, kinds, seen_at, created_at) VALUES (?, ?, 'mac', 'herdr', '{"claude":"2.1.0","codex":"0.50.0"}', 1, 1), (?, ?, 'pc', 'herdr', NULL, 1, 1)`, [MAC, ME, PC, ME]);
  /** A connection (one Claude session) on `machine`. */
  const conn = (id: string, machine: string | null = MAC) => {
    const at = Date.now();
    sqlite.run(`INSERT INTO agents (id, email, client, machine_id, seen_at, created_at) VALUES (?, ?, 'claude-code', ?, ?, ?)`, [id, ME, machine, at, at]);
    while (Date.now() <= at + 1);
  };
  return { sqlite, db: d1(sqlite), conn };
}
/** An agent of a Claude opened by hand in `folder` on MAC (made before sessions stopped getting agents): sessions there bind it. */
const handAgent = (w: { db: D1Database }, name: string, folder = FOLDER) =>
  createRoomAgent(w.db as never, { email: ME, book: ROOM, name, kind: "claude", machine: MAC, folder, on: true, exact: true });

const call = (agent: string, o: { token?: string; folder?: string } = {}) => ({
  agent,
  email: ME,
  client: "claude-code",
  session: null,
  folder: o.folder ?? null,
  role: null,
  seat: seatOf(o.token ?? null),
});
const add = async (w: ReturnType<typeof world>, o: { machine?: string; kind?: string; name?: string; book?: string } = {}) => {
  const r = await addAgent(w.db as never, ME, { book: o.book ?? ROOM, machine: o.machine ?? MAC, kind: o.kind ?? "claude", name: o.name });
  if ("error" in r) throw new Error(r.error);
  return r;
};

test("the desired list: the managed agents switched on for this machine, each with its token and epoch", async () => {
  const w = world();
  const a = await add(w);
  const b = await add(w, { name: "reviewer", kind: "codex", book: ROOM_B });
  const list = await desiredFor(w.db as never, ME, MAC);
  expect(list.map((d) => [d.name, d.room_id, d.kind])).toEqual([
    ["claude", ROOM, "claude"],
    ["reviewer", ROOM_B, "codex"],
  ]);
  expect(list[0].token).toMatch(new RegExp(`^${a.id}:[a-f0-9]{32}$`));
  expect(list[0].epoch).toBe(0);
  // The same token at the next read (it is made once).
  expect((await desiredFor(w.db as never, ME, MAC))[0].token).toBe(list[0].token);
  expect(b.name).toBe("reviewer");
});

test("the desired list leaves out: another machine's agents, sessions opened by hand, agents switched off, removed agents, archived rooms", async () => {
  const w = world();
  await add(w);
  // Another machine's agent: only in that machine's list.
  await add(w, { machine: PC, name: "pc-claude" });
  expect((await desiredFor(w.db as never, ME, PC)).map((d) => d.name)).toEqual(["pc-claude"]);
  // A Claude opened by hand on MAC (standalone): it runs, but it is never in the list.
  await handAgent(w, "claude-2");
  w.conn("s_hand");
  expect((await selfIn(w.db, call("s_hand", { folder: FOLDER }), ROOM))?.name).toBe("claude-2");
  // Off.
  const off = await add(w, { name: "off-one" });
  await seatSwitch.row(w.db as never, ME, off.id, ROOM, false);
  // Removed.
  const gone = await add(w, { name: "gone" });
  expect(await removeAgent(w.db as never, ME, ROOM, gone.id)).toEqual({ ok: true });
  expect((await desiredFor(w.db as never, ME, MAC)).map((d) => d.name)).toEqual(["claude"]);
  // An archived room: none of its agents.
  w.sqlite.run(`UPDATE members SET archived_at = 1 WHERE book_id = ? AND email = ?`, [ROOM, ME]);
  expect(await desiredFor(w.db as never, ME, MAC)).toEqual([]);
  // Another person's machine id with my email: nothing of theirs.
  expect(await desiredFor(w.db as never, OTHER, MAC)).toEqual([]);
});

test("a room archived for everyone (books.archived_at) leaves the desired list, and comes back on restore", async () => {
  const w = world();
  await add(w);
  expect((await desiredFor(w.db as never, ME, MAC)).map((d) => d.name)).toEqual(
    ["claude"],
  );
  // Another member archived it: the runner closes its agent; nothing of the agent is removed or switched off.
  w.sqlite.run(
    `UPDATE books SET archived_at = 1, archived_by = ? WHERE id = ?`,
    [OTHER, ROOM],
  );
  expect(await desiredFor(w.db as never, ME, MAC)).toEqual([]);
  w.sqlite.run(
    `UPDATE books SET archived_at = NULL, archived_by = NULL WHERE id = ?`,
    [ROOM],
  );
  expect((await desiredFor(w.db as never, ME, MAC)).map((d) => d.name)).toEqual(
    ["claude"],
  );
});

test("desiredFromRows is pure: another machine, an unknown kind or no token is left out", () => {
  const row = { agent_id: `a_${"1".repeat(32)}`, room_id: ROOM, title: "T", name: "x", kind: "claude", machine: MAC, nonce: "f".repeat(32), epoch: 3, session: null, listening: 0 };
  expect(desiredFromRows([row], MAC)).toHaveLength(1);
  expect(desiredFromRows([{ ...row, machine: PC }], MAC)).toEqual([]);
  expect(desiredFromRows([{ ...row, kind: "sandbox" }], MAC)).toEqual([]);
  expect(desiredFromRows([{ ...row, nonce: null }], MAC)).toEqual([]);
});

test("switching an agent on starts a new launch: epoch + 1 and a new token; the older token can no longer bind it", async () => {
  const w = world();
  const a = await add(w);
  const [first] = await desiredFor(w.db as never, ME, MAC);
  w.conn("s_1");
  expect((await selfIn(w.db, call("s_1", { token: first.token }), ROOM))?.name).toBe("claude");
  await seatSwitch.row(w.db as never, ME, a.id, ROOM, false);
  expect(await desiredFor(w.db as never, ME, MAC)).toEqual([]);
  await seatSwitch.row(w.db as never, ME, a.id, ROOM, true);
  const [second] = await desiredFor(w.db as never, ME, MAC);
  expect(second.epoch).toBe(first.epoch + 1);
  expect(second.token).not.toBe(first.token);
  // A Claude of the older launch (a /clear keeps its env) is refused with the reason.
  w.conn("s_old");
  const refused = selfIn(w.db, call("s_old", { token: first.token }), ROOM);
  await expect(refused).rejects.toBeInstanceOf(AgentRefused);
  // The new launch binds.
  w.conn("s_2");
  expect((await selfIn(w.db, call("s_2", { token: second.token }), ROOM))?.name).toBe("claude");
});

test("the launch token binds before the switch is read: a runner's Claude is never told 'switched off' by another seat", async () => {
  const w = world();
  // An old seat on the machine, switched off (the persona-less @claude of the production case).
  w.conn("s_hand");
  await selfIn(w.db, call("s_hand", { folder: FOLDER }), ROOM);
  await seatSwitch.agent(w.db as never, ME, "s_hand", ROOM, false);
  const a = await add(w, { name: "bugmachine" });
  const [d] = await desiredFor(w.db as never, ME, MAC);
  expect(d.agent_id).toBe(a.id);
  w.conn("s_run");
  // Before the bind, the connection follows the machine's newest seat (off): this is what told it "switched off".
  // Unmanaged seats come first, so the fallback does not pick the runner's agent either way.
  expect(await offIn(w.db as never, "s_run", ROOM)).not.toBeNull();
  // The tools bind the token first (src/agent.ts bindToken): then the connection runs its own agent, which is on.
  expect((await selfIn(w.db, call("s_run", { token: d.token }), ROOM))?.name).toBe("bugmachine");
  expect(await offIn(w.db as never, "s_run", ROOM)).toBeNull();
});

test("a wrong token is refused with a clear reason, never a new agent", async () => {
  const w = world();
  const a = await add(w);
  w.conn("s_x");
  await expect(selfIn(w.db, call("s_x", { token: `${a.id}:${"0".repeat(32)}` }), ROOM)).rejects.toThrow(AgentRefused);
  expect(w.sqlite.query(`SELECT count(*) AS n FROM room_agents WHERE book_id = ?`).get(ROOM)).toEqual({ n: 1 });
});

test("delete while it runs: it leaves the desired list, its Claude is told it was removed, and it cannot bind again", async () => {
  const w = world();
  const a = await add(w, { name: "reviewer" });
  const [d] = await desiredFor(w.db as never, ME, MAC);
  w.conn("s_rv");
  expect((await selfIn(w.db, call("s_rv", { token: d.token }), ROOM))?.name).toBe("reviewer");
  expect(await removeAgent(w.db as never, ME, ROOM, a.id)).toEqual({ ok: true });
  expect(await desiredFor(w.db as never, ME, MAC)).toEqual([]);
  expect(await removedIn(w.db as never, { agent: "s_rv", email: ME }, ROOM)).toBe("reviewer");
  w.conn("s_rv2");
  await expect(selfIn(w.db, call("s_rv2", { token: d.token }), ROOM)).rejects.toThrow(AgentRefused);
  // Its name is free again in the room.
  expect((await add(w, { name: "reviewer" })).name).toBe("reviewer");
});

test("delete while its machine is offline: it is gone from the list the machine gets when it reconnects", async () => {
  const w = world();
  const a = await add(w, { machine: PC });
  expect(await removeAgent(w.db as never, ME, ROOM, a.id)).toEqual({ ok: true });
  expect(await desiredFor(w.db as never, ME, PC)).toEqual([]);
});

test("delete a session opened by hand (standalone): its next call is refused with 'removed', and it ends its listen", async () => {
  const w = world();
  await handAgent(w, "claude");
  w.conn("s_hand");
  const self = (await selfIn(w.db, call("s_hand", { folder: FOLDER }), ROOM))!;
  const id = (w.sqlite.query(`SELECT agent_id FROM room_agents WHERE name = ?`).get(self.name) as { agent_id: string }).agent_id;
  expect(await removeAgent(w.db as never, ME, ROOM, id)).toEqual({ ok: true });
  expect(await removedIn(w.db as never, { agent: "s_hand", email: ME }, ROOM)).toBe(self.name);
  await expect(selfIn(w.db, call("s_hand", { folder: FOLDER }), ROOM)).rejects.toThrow(/removed/);
});

test("rename while it runs: the running session reads its new name; no restart (same token and epoch)", async () => {
  const w = world();
  const a = await add(w);
  const [d] = await desiredFor(w.db as never, ME, MAC);
  w.conn("s_1");
  expect((await selfIn(w.db, call("s_1", { token: d.token }), ROOM))?.name).toBe("claude");
  expect(await renameAgent(w.db as never, ME, ROOM, a.id, "@Reviewer")).toEqual({ ok: true, name: "reviewer" });
  expect((await selfIn(w.db, call("s_1", { token: d.token }), ROOM))?.name).toBe("reviewer");
  const [after] = await desiredFor(w.db as never, ME, MAC);
  expect([after.name, after.token, after.epoch]).toEqual(["reviewer", d.token, d.epoch]);
});

test("rename while offline, and the name is unique per person and room", async () => {
  const w = world();
  const a = await add(w, { machine: PC });
  await add(w, { name: "taken" });
  expect(await renameAgent(w.db as never, ME, ROOM, a.id, "taken")).toMatchObject({ status: 409 });
  expect(await renameAgent(w.db as never, ME, ROOM, a.id, "Bad Name!")).toMatchObject({ status: 400 });
  expect(await renameAgent(w.db as never, ME, ROOM, a.id, "pc-agent")).toEqual({ ok: true, name: "pc-agent" });
  expect((await desiredFor(w.db as never, ME, PC)).map((d) => d.name)).toEqual(["pc-agent"]);
  // The same name in another room, or of another person, is fine.
  const b = await add(w, { book: ROOM_B, name: "x" });
  expect(await renameAgent(w.db as never, ME, ROOM_B, b.id, "taken")).toEqual({ ok: true, name: "taken" });
  // Someone else's agent: not yours.
  expect(await renameAgent(w.db as never, OTHER, ROOM, a.id, "mine")).toMatchObject({ status: 404 });
  expect(await removeAgent(w.db as never, OTHER, ROOM, a.id)).toMatchObject({ status: 404 });
});

test("an agent's picture: only yours, checked like every picture, versioned on its seat, cleared on request", async () => {
  const w = world();
  const a = await add(w);
  const kept = new Map<string, unknown>();
  const files = { put: async (k: string, v: unknown) => void kept.set(k, v), delete: async (k: string) => void kept.delete(k) };
  const png = { type: "image/png", body: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).buffer as ArrayBuffer };
  const set = (who: string, img: typeof png | null) => setAgentAvatar(w.db as never, files as never, who, ROOM, a.id, img);
  expect(await set(OTHER, png)).toMatchObject({ status: 404 });
  expect(await set(ME, { ...png, type: "image/gif" })).toMatchObject({ status: 415 });
  expect(await set(ME, { ...png, type: "image/jpeg" })).toMatchObject({ status: 415 });
  expect(await set(ME, { ...png, body: new ArrayBuffer(256_001) })).toMatchObject({ status: 413 });
  expect(kept.size).toBe(0);
  const done = (await set(ME, png)) as { ok: true; avatar: number };
  expect([...kept.keys()]).toEqual([`agent-avatars/${a.id}`]);
  const stored = () => (w.sqlite.query(`SELECT avatar FROM room_agents WHERE agent_id = ?`).get(a.id) as { avatar: number | null }).avatar;
  expect(stored()).toBe(done.avatar);
  expect(await set(ME, null)).toEqual({ ok: true, avatar: null });
  expect(kept.size).toBe(0);
  expect(stored()).toBeNull();
});

test("add: only a kind the machine has, only your machine", async () => {
  const w = world();
  expect(await addAgent(w.db as never, ME, { book: ROOM, machine: PC, kind: "codex" })).toMatchObject({ status: 400 });
  expect(await addAgent(w.db as never, OTHER, { book: ROOM, machine: MAC, kind: "claude" })).toMatchObject({ status: 404 });
  expect(await addAgent(w.db as never, ME, { book: ROOM, machine: MAC, kind: "vim" })).toMatchObject({ status: 400 });
});

test("the runner's report: acked and started for the current launch only; an older launch changes nothing", async () => {
  const w = world();
  const a = await add(w);
  await seatSwitch.row(w.db as never, ME, a.id, ROOM, false);
  await seatSwitch.row(w.db as never, ME, a.id, ROOM, true);
  const [d] = await desiredFor(w.db as never, ME, MAC);
  const stage = () => w.sqlite.query(`SELECT runner_at, started_at FROM room_agents WHERE agent_id = ?`).get(a.id) as { runner_at: number | null; started_at: number | null };
  const old = parseReport({ v: "1.10.10", agents: [{ agent_id: a.id, epoch: d.epoch - 1, state: "opening" }] })!;
  expect(await applyRunnerReport(w.db as never, ME, MAC, old)).toBe(false);
  expect(stage()).toEqual({ runner_at: null, started_at: null });
  const now = parseReport({ v: "1.10.10", agents: [{ agent_id: a.id, epoch: d.epoch, state: "opening", terminal: "t1" }] })!;
  expect(await applyRunnerReport(w.db as never, ME, MAC, now, 5_000_000_000_000)).toBe(true);
  expect(stage()).toEqual({ runner_at: 5_000_000_000_000, started_at: 5_000_000_000_000 });
  expect(w.sqlite.query(`SELECT runner_v FROM machines WHERE id = ?`).get(MAC)).toEqual({ runner_v: "1.10.10" });
  // Another machine cannot report this agent.
  expect(await applyRunnerReport(w.db as never, ME, PC, now)).toBe(false);
});

test("the runner's report: the machine's subscription usage is parsed, kept, and kept when a report has none", async () => {
  const w = world();
  const usage = () => (w.sqlite.query(`SELECT usage FROM machines WHERE id = ?`).get(MAC) as { usage: string | null }).usage;
  const sent = parseReport({
    v: "1.10.10",
    agents: [],
    usage: {
      claude: { five_hour: { pct: 41.6, resets_at: 1_800_000_000 }, seven_day: { pct: 140, resets_at: "x" }, at: 1_700_000_000_000 },
      codex: { seven_day: { pct: "8" }, at: 1_700_000_000_000 },
      other: { five_hour: { pct: 1, resets_at: 1 }, at: 1 },
    },
  })!;
  // Percents are clamped and rounded, a bad reset is 0, an entry without a window and an unknown client are dropped.
  expect(sent.usage).toEqual({ claude: { five_hour: { pct: 42, resets_at: 1_800_000_000 }, seven_day: { pct: 100, resets_at: 0 }, at: 1_700_000_000_000 } });
  await applyRunnerReport(w.db as never, ME, MAC, sent);
  expect(JSON.parse(usage()!)).toEqual(sent.usage!);
  await applyRunnerReport(w.db as never, ME, MAC, parseReport({ v: "1.10.10", agents: [] })!);
  expect(JSON.parse(usage()!)).toEqual(sent.usage!);
  // Another person's report does not write this machine.
  await applyRunnerReport(w.db as never, OTHER, MAC, parseReport({ v: "1.10.10", agents: [], usage: { codex: { five_hour: { pct: 1, resets_at: 1 }, at: 2 } } })!);
  expect(JSON.parse(usage()!)).toEqual(sent.usage!);
});

test("the runner's report: asking (a menu waits in the room) moves the start, running does not", async () => {
  const w = world();
  const a = await add(w);
  await seatSwitch.row(w.db as never, ME, a.id, ROOM, false);
  await seatSwitch.row(w.db as never, ME, a.id, ROOM, true);
  const [d] = await desiredFor(w.db as never, ME, MAC);
  const started = () => (w.sqlite.query(`SELECT started_at FROM room_agents WHERE agent_id = ?`).get(a.id) as { started_at: number }).started_at;
  const report = (state: string) => parseReport({ v: "1.10.24", agents: [{ agent_id: a.id, epoch: d.epoch, state, terminal: "t1" }] })!;
  const t0 = 5_000_000_000_000;
  await applyRunnerReport(w.db as never, ME, MAC, report("opening"), t0);
  await applyRunnerReport(w.db as never, ME, MAC, report("running"), t0 + 60_000);
  expect(started()).toBe(t0);
  await applyRunnerReport(w.db as never, ME, MAC, report("asking"), t0 + 110_000);
  expect(started()).toBe(t0 + 110_000);
  // An unknown state (a newer runner on an older server, or the reverse) is dropped, not taken as another.
  expect(parseReport({ v: "1.10.24", agents: [{ agent_id: a.id, epoch: d.epoch, state: "dancing" }] })!.agents).toEqual([]);
});

test("the runner's report: gave_up turns the switch off now, with its screen and the stage it failed in; on again clears it", async () => {
  const w = world();
  const a = await add(w);
  await seatSwitch.row(w.db as never, ME, a.id, ROOM, false);
  await seatSwitch.row(w.db as never, ME, a.id, ROOM, true);
  const [d] = await desiredFor(w.db as never, ME, MAC);
  const row = () =>
    w.sqlite.query(`SELECT on_, off_reason, off_detail FROM room_agents WHERE agent_id = ?`).get(a.id) as { on_: number; off_reason: string | null; off_detail: string | null };
  const report = (state: string, epoch = d.epoch) =>
    parseReport({ v: "1.10.141", agents: [{ agent_id: a.id, epoch, state, error: "Do you trust the files in this folder? / ❯ 1. Yes" }] })!;
  const t0 = 5_000_000_000_000;
  // An older launch's report changes nothing.
  expect(await applyRunnerReport(w.db as never, ME, MAC, report("gave_up", d.epoch - 1), t0)).toBe(false);
  expect(row().on_).toBe(1);
  // Its terminal opened (started_at of this turn on): its client did not take the agent.
  await applyRunnerReport(w.db as never, ME, MAC, report("opening"), t0);
  expect(await applyRunnerReport(w.db as never, ME, MAC, report("gave_up"), t0 + 240_000)).toBe(true);
  expect(row()).toEqual({ on_: 0, off_reason: "bind", off_detail: "Do you trust the files in this folder? / ❯ 1. Yes" });
  expect((await desiredFor(w.db as never, ME, MAC)).length).toBe(0);
  // On again: a new launch with no reason and no screen; a gave_up before any terminal opened is the runner's.
  await seatSwitch.row(w.db as never, ME, a.id, ROOM, true);
  expect(row()).toEqual({ on_: 1, off_reason: null, off_detail: null });
  const [d2] = await desiredFor(w.db as never, ME, MAC);
  // A live session that took the agent is not stuck: gave_up leaves its switch on.
  w.sqlite.run(`UPDATE agents SET state = 'live', conn_id = 'c1' WHERE id = ?`, [a.id]);
  await applyRunnerReport(w.db as never, ME, MAC, report("gave_up", d2.epoch), t0 + 300_000);
  expect(row().on_).toBe(1);
  w.sqlite.run(`UPDATE agents SET state = 'ended', conn_id = NULL WHERE id = ?`, [a.id]);
  await applyRunnerReport(w.db as never, ME, MAC, report("gave_up", d2.epoch), t0 + 300_000);
  expect(row().off_reason).toBe("runner");
});

test("the runner's report: booting (a new Codex runs, no listener yet) moves the start, for BOOT_HOLD from the switch", async () => {
  const w = world();
  const a = await add(w);
  await seatSwitch.row(w.db as never, ME, a.id, ROOM, false);
  await seatSwitch.row(w.db as never, ME, a.id, ROOM, true);
  const [d] = await desiredFor(w.db as never, ME, MAC);
  const sw = (w.sqlite.query(`SELECT switched_at FROM room_agents WHERE agent_id = ?`).get(a.id) as { switched_at: number }).switched_at;
  const started = () => (w.sqlite.query(`SELECT started_at FROM room_agents WHERE agent_id = ?`).get(a.id) as { started_at: number }).started_at;
  const report = (state: string) => parseReport({ v: "1.10.108", agents: [{ agent_id: a.id, epoch: d.epoch, state, terminal: "t1" }] })!;
  await applyRunnerReport(w.db as never, ME, MAC, report("opening"), sw + 1_000);
  await applyRunnerReport(w.db as never, ME, MAC, report("booting"), sw + STAGE_WAIT.starting);
  expect(started()).toBe(sw + STAGE_WAIT.starting);
  // Not settled while it boots: past STAGE_WAIT.starting from the launch, inside it from the last booting report.
  online(w, sw + STAGE_WAIT.starting + 60_000);
  expect(await settle(w, sw + STAGE_WAIT.starting + 60_000)).toBe(0);
  // Past BOOT_HOLD from the switch, booting moves nothing, and the switch fails as before.
  await applyRunnerReport(w.db as never, ME, MAC, report("booting"), sw + BOOT_HOLD + 1);
  expect(started()).toBe(sw + STAGE_WAIT.starting);
  online(w, sw + BOOT_HOLD + 1);
  expect(await settle(w, sw + BOOT_HOLD + 1)).toBe(1);
});

test("delete (the trash): the removed agent is in its machine's kill list until its runner reports it killed", async () => {
  const w = world();
  const a = await add(w, { name: "reviewer" });
  const keep = await add(w, { name: "keeper" });
  // Make the epochs differ, so the kill entry's epoch is checked.
  await seatSwitch.row(w.db as never, ME, a.id, ROOM, false);
  await seatSwitch.row(w.db as never, ME, a.id, ROOM, true);
  const d = (await desiredFor(w.db as never, ME, MAC)).find((x) => x.agent_id === a.id)!;
  expect(d.epoch).toBeGreaterThan(0);
  const t0 = Date.now();
  expect(await removeAgent(w.db as never, ME, ROOM, a.id, t0)).toEqual({ ok: true });
  // Only the removed one, only on its machine, only for its person.
  expect(await killFor(w.db as never, ME, MAC, t0)).toEqual([{ agent_id: a.id, epoch: d.epoch }]);
  expect(await killFor(w.db as never, ME, PC, t0)).toEqual([]);
  expect(await killFor(w.db as never, OTHER, MAC, t0)).toEqual([]);
  expect((await desiredFor(w.db as never, ME, MAC)).map((x) => x.agent_id)).toEqual([keep.id]);
  // Another machine cannot report it killed.
  const killed = parseReport({ v: "1.10.11", agents: [{ agent_id: a.id, epoch: d.epoch, state: "killed", terminal: "t9" }] })!;
  expect(killed.agents).toEqual([{ agent_id: a.id, epoch: d.epoch, state: "killed", terminal: "t9" }]);
  expect(await applyRunnerReport(w.db as never, ME, PC, killed)).toBe(false);
  expect(await killFor(w.db as never, ME, MAC, t0)).toHaveLength(1);
  // Its runner's report: it leaves the list (a change: the app reads again and the row leaves).
  expect(await applyRunnerReport(w.db as never, ME, MAC, killed)).toBe(true);
  expect(await killFor(w.db as never, ME, MAC, t0)).toEqual([]);
  expect(await applyRunnerReport(w.db as never, ME, MAC, killed)).toBe(false);
  // The removed agent still refuses its Claude (state stays 'removed').
  expect(w.sqlite.query(`SELECT state, end_reason FROM agents WHERE id = ?`).get(a.id)).toEqual({ state: "removed", end_reason: "killed" });
  // A killed report for an agent that is on changes nothing.
  expect(await applyRunnerReport(w.db as never, ME, MAC, parseReport({ v: "1.10.11", agents: [{ agent_id: keep.id, epoch: 0, state: "killed" }] })!)).toBe(false);
});

test("the kill list: switched off is not in it (the gentle close), and a removal older than KILL_WINDOW leaves it", async () => {
  const w = world();
  const off = await add(w, { name: "off-one" });
  await seatSwitch.row(w.db as never, ME, off.id, ROOM, false);
  expect(await killFor(w.db as never, ME, MAC)).toEqual([]);
  const gone = await add(w, { name: "gone" });
  const t0 = Date.now();
  await removeAgent(w.db as never, ME, ROOM, gone.id, t0);
  expect(await killFor(w.db as never, ME, MAC, t0 + KILL_WINDOW - 1)).toHaveLength(1);
  expect(await killFor(w.db as never, ME, MAC, t0 + KILL_WINDOW + 1)).toEqual([]);
  // A session opened by hand is not the runner's: never in the list.
  await handAgent(w, "claude");
  w.conn("s_hand");
  const self = await selfIn(w.db, call("s_hand", { folder: FOLDER }), ROOM);
  const hand = (w.sqlite.query(`SELECT agent_id FROM room_agents WHERE name = ?`).get(self!.name) as { agent_id: string }).agent_id;
  await removeAgent(w.db as never, ME, ROOM, hand, t0);
  expect((await killFor(w.db as never, ME, MAC, t0)).map((k) => k.agent_id)).toEqual([gone.id]);
});

test("parseReport drops anything odd; reconciles() says which runner takes the desired list", () => {
  expect(parseReport(null)).toBeNull();
  expect(parseReport({ v: "x", agents: [] })).toBeNull();
  expect(parseReport({ v: "1.10.10", agents: [{ agent_id: "bad", state: "running" }, { agent_id: `a_${"1".repeat(32)}`, state: "weird" }] })).toEqual({ v: "1.10.10", agents: [] });
  expect(reconciles("1.10.9")).toBe(false);
  expect(reconciles("1.10.10")).toBe(true);
  expect(reconciles(null)).toBe(false);
});

test("remove: the agent enters its machine's kill list until its runner reports it killed", async () => {
  const w = world();
  const a = await add(w);
  const [d] = await desiredFor(w.db as never, ME, MAC);
  const t0 = Date.now();
  expect(await removeAgent(w.db as never, ME, ROOM, a.id, t0)).toEqual({ ok: true });
  expect(await killFor(w.db as never, ME, MAC, t0 + 1)).toEqual([{ agent_id: a.id, epoch: d.epoch }]);
  // Not another machine's list; not after KILL_WINDOW (its runner then closes it the gentle way).
  expect(await killFor(w.db as never, ME, PC, t0 + 1)).toEqual([]);
  expect(await killFor(w.db as never, ME, MAC, t0 + KILL_WINDOW + 1)).toEqual([]);
  // Another machine cannot report it killed.
  const killed = parseReport({ v: "1.10.11", agents: [{ agent_id: a.id, epoch: d.epoch, state: "killed" }] })!;
  expect(await applyRunnerReport(w.db as never, ME, PC, killed)).toBe(false);
  expect(await applyRunnerReport(w.db as never, ME, MAC, killed)).toBe(true);
  expect(await killFor(w.db as never, ME, MAC, t0 + 1)).toEqual([]);
  expect(w.sqlite.query(`SELECT end_reason, end_error FROM agents WHERE id = ?`).get(a.id)).toEqual({ end_reason: "killed", end_error: null });
});

test("kill_failed: the reason is kept for the app, the runner retries for KILL_RETRY, and a later killed clears it", async () => {
  const w = world();
  const a = await add(w);
  const t0 = Date.now();
  await removeAgent(w.db as never, ME, ROOM, a.id, t0);
  const reason = "pid 300 (claude) still running after SIGKILL";
  const failed = parseReport({ v: "1.10.11", agents: [{ agent_id: a.id, epoch: 1, state: "kill_failed", error: reason }] })!;
  expect(failed.agents[0]).toMatchObject({ state: "kill_failed", error: reason });
  expect(await applyRunnerReport(w.db as never, ME, MAC, failed, t0)).toBe(true);
  // The same error again changes nothing (no new poke to the app).
  expect(await applyRunnerReport(w.db as never, ME, MAC, failed, t0)).toBe(false);
  expect(w.sqlite.query(`SELECT end_reason, end_error FROM agents WHERE id = ?`).get(a.id)).toEqual({ end_reason: "kill_failed", end_error: reason });
  // Still in the kill list past KILL_WINDOW (the runner tries again), until KILL_RETRY.
  expect((await killFor(w.db as never, ME, MAC, t0 + KILL_WINDOW + 1)).map((k) => k.agent_id)).toEqual([a.id]);
  expect(await killFor(w.db as never, ME, MAC, t0 + KILL_RETRY + 1)).toEqual([]);
  const killed = parseReport({ v: "1.10.11", agents: [{ agent_id: a.id, epoch: 1, state: "killed" }] })!;
  expect(await applyRunnerReport(w.db as never, ME, MAC, killed)).toBe(true);
  expect(w.sqlite.query(`SELECT end_reason, end_error FROM agents WHERE id = ?`).get(a.id)).toEqual({ end_reason: "killed", end_error: null });
});

test("killed or kill_failed never touches an agent that was not removed", async () => {
  const w = world();
  const a = await add(w);
  const r = parseReport({ v: "1.10.11", agents: [{ agent_id: a.id, epoch: 1, state: "killed" }, { agent_id: a.id, epoch: 1, state: "kill_failed", error: "x" }] })!;
  expect(await applyRunnerReport(w.db as never, ME, MAC, r)).toBe(false);
  expect(w.sqlite.query(`SELECT state, end_reason FROM agents WHERE id = ?`).get(a.id)).toMatchObject({ end_reason: null });
  expect(kills("1.10.10")).toBe(false);
  expect(kills("1.10.11")).toBe(true);
});

// ---- on and not listening is not a state that stays (Gimenes, Dec 2026; src/switchSettle.ts) ----

const offRow = (w: ReturnType<typeof world>, agent: string) =>
  w.sqlite.query(`SELECT on_, off_reason FROM room_agents WHERE agent_id = ?`).get(agent) as { on_: number; off_reason: string | null };
const online = (w: ReturnType<typeof world>, at = Date.now()) => w.sqlite.run(`UPDATE machines SET seen_at = ?, runner_v = '1.10.10'`, [at]);
const settle = (w: ReturnType<typeof world>, at: number) => settleSwitches(w.db as never, { email: ME, book: ROOM }, at);

test("an agent the runner does not open in time goes off with the reason, and leaves the desired list; on again is a new launch", async () => {
  const w = world();
  const t = Date.now();
  online(w, t);
  const a = await add(w);
  expect(await settle(w, t + 1_000)).toBe(0);
  expect(offRow(w, a.id)).toEqual({ on_: 1, off_reason: null });
  expect(await settle(w, t + STAGE_WAIT.sending + 1_000)).toBe(1);
  expect(offRow(w, a.id)).toEqual({ on_: 0, off_reason: "runner" });
  expect(await desiredFor(w.db as never, ME, MAC)).toEqual([]);
  // Its person turns it on again: the reason is gone and the runner gets a new launch.
  await seatSwitch.row(w.db as never, ME, a.id, ROOM, true);
  expect(offRow(w, a.id)).toEqual({ on_: 1, off_reason: null });
  expect((await desiredFor(w.db as never, ME, MAC))[0]).toMatchObject({ agent_id: a.id, epoch: 1 });
});

test("listening or working holds the switch; a Claude that ran and exited turns it off ('ended'), and the runner does not reopen it", async () => {
  const w = world();
  const t = Date.now();
  online(w, t);
  const a = await add(w);
  const [d] = await desiredFor(w.db as never, ME, MAC);
  w.conn("s_1");
  expect((await selfIn(w.db, call("s_1", { token: d.token }), ROOM))?.name).toBe("claude");
  w.sqlite.run(`UPDATE agents SET listening_at = ?, listen_room = ? WHERE id = 's_1'`, [t, ROOM]);
  online(w, t + 10 * 60_000);
  expect(await settle(w, t + 10 * 60_000)).toBe(0);
  // It works on a message (no wait for an hour): its hub says its Claude lives, so it holds.
  online(w, t + 3600_000);
  expect(await settle(w, t + 3600_000)).toBe(0);
  // Its Claude exits: the hub's list has no session for it.
  await applyLiveSessions(w.db as never, ME, MAC, [], t + 3600_000);
  expect(await settle(w, t + 3600_001)).toBe(1);
  expect(offRow(w, a.id)).toEqual({ on_: 0, off_reason: "ended" });
  expect(await desiredFor(w.db as never, ME, MAC)).toEqual([]);
});

test("a machine whose hub dropped (a laptop that sleeps): reconnecting for a while, then off as 'offline'", async () => {
  const w = world();
  const t = Date.now();
  online(w, t);
  const a = await add(w);
  const [d] = await desiredFor(w.db as never, ME, MAC);
  w.conn("s_1");
  await selfIn(w.db, call("s_1", { token: d.token }), ROOM);
  await markMachineDown(w.db as never, ME, MAC, t);
  expect(await settle(w, t + 60_000)).toBe(0);
  expect(await settle(w, t + STAGE_WAIT.reconnecting + 1_000)).toBe(1);
  expect(offRow(w, a.id)).toEqual({ on_: 0, off_reason: "offline" });
});

test("a session opened by hand: on while it works, off when it goes quiet, back on when it calls again; off by its person stays off", async () => {
  const w = world();
  const t = Date.now();
  const h = (await handAgent(w, "claude"))!;
  w.conn("s_h");
  expect((await selfIn(w.db, call("s_h", { folder: FOLDER }), ROOM))?.name).toBe("claude");
  expect(await settle(w, t + 60_000)).toBe(0);
  // No call for longer than SESSION_FRESH: it ended (quiet), and its switch is off.
  expect(await settle(w, t + 13 * 60_000)).toBe(1);
  expect(offRow(w, h.id)).toEqual({ on_: 0, off_reason: "ended" });
  expect(w.sqlite.query(`SELECT state, end_reason FROM agents WHERE id = ?`).get(h.id)).toEqual({ state: "ended", end_reason: "quiet" });
  // It calls again: live, and on again by itself.
  await selfIn(w.db, call("s_h", { folder: FOLDER }), ROOM);
  expect(offRow(w, h.id)).toEqual({ on_: 1, off_reason: null });
  // Its person turns it off: a later call does not turn it on.
  await seatSwitch.row(w.db as never, ME, h.id, ROOM, false);
  w.sqlite.run(`UPDATE agents SET state = 'ended' WHERE id = ?`, [h.id]);
  await selfIn(w.db, call("s_h", { folder: FOLDER }), ROOM);
  expect(offRow(w, h.id)).toEqual({ on_: 0, off_reason: null });
});

test("a session opened by hand turned on with no session: it waits for one, then goes off ('session'); a new session in its folder turns it on", async () => {
  const w = world();
  const t = Date.now();
  const h = (await handAgent(w, "claude"))!;
  expect(await settle(w, t + 60_000)).toBe(0);
  expect(await settle(w, t + STAGE_WAIT.waiting + 1_000)).toBe(1);
  expect(offRow(w, h.id)).toEqual({ on_: 0, off_reason: "session" });
  w.conn("s_new");
  expect((await selfIn(w.db, call("s_new", { folder: FOLDER }), ROOM))?.name).toBe("claude");
  expect(offRow(w, h.id)).toEqual({ on_: 1, off_reason: null });
});

test("settle by machine: only that machine's switches", async () => {
  const w = world();
  const t = Date.now();
  online(w, t);
  const a = await add(w);
  const b = await add(w, { machine: PC, name: "pc-claude" });
  expect(await settleSwitches(w.db as never, { email: ME, machine: PC }, t + STAGE_WAIT.sending + 1_000)).toBe(1);
  expect(offRow(w, b.id).on_).toBe(0);
  expect(offRow(w, a.id).on_).toBe(1);
});

/** The events of one name that track() wrote, oldest first: the user and the dims. */
const events = (w: ReturnType<typeof world>, name: string) =>
  (w.sqlite.query(`SELECT user, dims FROM events WHERE name = ? ORDER BY id`).all(name) as { user: string; dims: string }[]).map((e) => ({
    user: e.user,
    dims: JSON.parse(e.dims) as Record<string, unknown>,
  }));

test("each switch the server turns off is an agent_off event: the reason, who settled it, the session's end and the stage ages", async () => {
  const w = world();
  const t = Date.now();
  online(w, t);
  const a = await add(w);
  const [d] = await desiredFor(w.db as never, ME, MAC);
  w.conn("s_1");
  await selfIn(w.db, call("s_1", { token: d.token }), ROOM);
  // Its hub's list leaves its session out an hour later: one agent_session_end, then the switch goes off.
  online(w, t + 3600_000);
  await applyLiveSessions(w.db as never, ME, MAC, [], t + 3600_000);
  expect(events(w, "agent_session_end")).toEqual([{ user: ME, dims: { machine: MAC, cause: "sessions", reported: 0, n: 1, agents: a.id } }]);
  expect(await settleSwitches(w.db as never, { email: ME, machine: MAC }, t + 3600_000 + 5_000, { via: "hub" })).toBe(1);
  const [off] = events(w, "agent_off");
  expect(off.user).toBe(ME);
  expect(off.dims).toMatchObject({ reason: "ended", via: "hub", book: ROOM, agent: a.id, machine: MAC, managed: true, state: "ended", end_reason: "exited", ended_s: 5, down: false, batch: 1 });
  expect(off.dims.on_s).toBeGreaterThanOrEqual(3600);
  // A settle that turns nothing off writes nothing.
  expect(await settleSwitches(w.db as never, { email: ME, machine: MAC }, t + 3600_000 + 10_000, { via: "hub" })).toBe(0);
  expect(events(w, "agent_off")).toHaveLength(1);
});

test("one settle that turns off several switches of a machine says so in each event (batch)", async () => {
  const w = world();
  const t = Date.now();
  online(w, t);
  await add(w);
  await add(w, { book: ROOM_B });
  expect(await settleSwitches(w.db as never, { email: ME, machine: MAC }, t + STAGE_WAIT.sending + 1_000, { via: "checkin" })).toBe(2);
  expect(events(w, "agent_off").map((e) => [e.dims.reason, e.dims.via, e.dims.batch])).toEqual([
    ["runner", "checkin", 2],
    ["runner", "checkin", 2],
  ]);
});

test("the runner's opens, failures and closes for a new launch are runner_agent events; its running reports are not", async () => {
  const w = world();
  const a = await add(w);
  const report = parseReport({
    v: "1.10.10",
    agents: [
      { agent_id: a.id, epoch: 0, state: "opening" },
      { agent_id: a.id, epoch: 0, state: "running", terminal: "t1" },
      { agent_id: a.id, epoch: 1, state: "failed", error: "herdr is not running" },
      { agent_id: a.id, epoch: 0, state: "closing", terminal: "t1" },
    ],
  })!;
  await applyRunnerReport(w.db as never, ME, MAC, report);
  expect(events(w, "runner_agent").map((e) => e.dims)).toEqual([
    { machine: MAC, runner_v: "1.10.10", agent: a.id, epoch: 0, state: "opening" },
    { machine: MAC, runner_v: "1.10.10", agent: a.id, epoch: 1, state: "failed", error: "herdr is not running" },
    { machine: MAC, runner_v: "1.10.10", agent: a.id, epoch: 0, state: "closing", terminal: "t1" },
  ]);
});

test("only an agent that a runner opens, or a session opened by hand that lives, can be turned on (owner, msg 7481)", async () => {
  const w = world();
  const t = Date.now();
  const h = (await handAgent(w, "claude"))!;
  w.conn("s_h");
  await selfIn(w.db, call("s_h", { folder: FOLDER }), ROOM);
  // Its session lives: its person turns it off and on again.
  expect(await seatSwitch.row(w.db as never, ME, h.id, ROOM, false)).toBe(true);
  expect(await seatSwitch.row(w.db as never, ME, h.id, ROOM, true)).toBe(true);
  // Its Claude exits: it falls, and the switch cannot turn it on (only its terminal, or remove).
  await applyLiveSessions(w.db as never, ME, MAC, [], t);
  expect(await settle(w, t + 1)).toBe(1);
  expect(await seatSwitch.row(w.db as never, ME, h.id, ROOM, true)).toBe("down");
  // By its session id too (it keeps its conn_id): refused, not "made" again by ensureSeat.
  expect(await seatSwitch.agent(w.db as never, ME, "s_h", ROOM, true)).toBe("down");
  expect(offRow(w, h.id)).toEqual({ on_: 0, off_reason: "ended" });
  // "Ligar Claude" does not turn it on either.
  await seatSwitch.mine(w.db as never, ME, ROOM, true);
  expect(offRow(w, h.id).on_).toBe(0);
  // Reopened in its terminal (the same session calls again): on by itself.
  await selfIn(w.db, call("s_h", { folder: FOLDER }), ROOM);
  expect(offRow(w, h.id)).toEqual({ on_: 1, off_reason: null });
  // Another person's agent id: not theirs.
  expect(await seatSwitch.row(w.db as never, OTHER, h.id, ROOM, true)).toBe(false);
});

test("two rooms keep independent listening heartbeats for the same session", () => {
  const { sqlite } = world();
  sqlite.run("INSERT INTO agents (id, listen_room, listening_at) VALUES ('s_1', 'second', 200)");
  sqlite.run("INSERT INTO agent_listeners VALUES ('s_1', 'first', 100), ('s_1', 'second', 200)");
  const at = (room: string) => sqlite.query<{ at: number }, [string]>(`SELECT ${roomListenAt("a", "?1")} AS at FROM agents a WHERE a.id = 's_1'`).get(room)?.at;
  expect([at("first"), at("second"), at("other")]).toEqual([100, 200, 0]);
});
