// Agents as people (src/personas.ts, Gimenes #6283, #6327): the migration of a machine to its main agent, each
// agent's switch per room (its seat, room_agents.on_, src/delivery.ts seatOn), and the agent's name in the room
// (src/agentNames.ts).
// D1 is a bun:sqlite stand-in.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { offAnswer, offIn, seatJoin, seatOn } from "../src/delivery";
import {
  createPersona,
  deletePersona,
  ensurePersonas,
  MACHINE_ROOMS_SQL,
  promoteMain,
  renamePersona,
  setPersonaRoom,
} from "../src/personas";
import { ROOM_AGENTS_SCHEMA, seatsOf } from "../src/roomAgents";
import { seatSwitch } from "../src/seatSwitch";
import { address } from "../src/router-rule";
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
        const r = sqlite.query(sql).run(...(args as never[]));
        return { meta: { changes: r.changes } };
      },
    };
    return st;
  };
  return {
    prepare: prep,
    async batch(sts: { run(): Promise<unknown> }[]) {
      const out = [];
      for (const s of sts) out.push(await s.run());
      return out;
    },
  } as unknown as D1Database;
}

const ME = "me@test.local";
const MAC = `m_${"a".repeat(32)}`;
const PC = `m_${"b".repeat(32)}`;
const ROOM_A = "roomaaaaaaaa",
  ROOM_B = "roombbbbbbbb";

function world() {
  const sqlite = new Database(":memory:");
  for (const q of [
    `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, role TEXT, machine_id TEXT, persona_id TEXT, listening_at INTEGER, listen_room TEXT, seen_at INTEGER)`,
    `CREATE TABLE members (book_id TEXT, email TEXT, claude_on INTEGER, archived_at INTEGER, position INTEGER)`,
    `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT, created_at INTEGER)`,
    `CREATE TABLE machines (id TEXT PRIMARY KEY, email TEXT, name TEXT, kind TEXT, kinds TEXT, seen_at INTEGER, created_at INTEGER)`,
    `CREATE TABLE machine_rooms (machine_id TEXT, book_id TEXT, on_ INTEGER, PRIMARY KEY (machine_id, book_id))`,
    `CREATE TABLE agent_rooms (agent TEXT, book_id TEXT, delivery INTEGER, name TEXT, PRIMARY KEY (agent, book_id))`,
    `CREATE TABLE agent_personas (id TEXT PRIMARY KEY, email TEXT, name TEXT, machine_id TEXT, kind TEXT, main INTEGER, created_at INTEGER)`,
    `CREATE UNIQUE INDEX agent_personas_name ON agent_personas (email, name)`,
    `CREATE TABLE persona_rooms (persona_id TEXT, book_id TEXT, on_ INTEGER, PRIMARY KEY (persona_id, book_id))`,
    ...ROOM_AGENTS_SCHEMA,
  ])
    sqlite.run(q);
  entityColumns(sqlite);
  sqlite.run(
    `INSERT INTO members (book_id, email, claude_on) VALUES (?, ?, 1), (?, ?, NULL)`,
    [ROOM_A, ME, ROOM_B, ME],
  );
  sqlite.run(`INSERT INTO books VALUES (?, 'A', 1), (?, 'B', 2)`, [
    ROOM_A,
    ROOM_B,
  ]);
  sqlite.run(
    `INSERT INTO machines VALUES (?, ?, 'mac', 'app', ?, 1, 1), (?, ?, 'pc', 'herdr', NULL, 1, 1)`,
    [MAC, ME, JSON.stringify({ claude: "2.1.332", codex: "0.170.0" }), PC, ME],
  );
  const delivers = (agent: string, book: string) =>
    (
      sqlite
        .query(
          `SELECT ${seatOn("?1")} AS d FROM agents ag JOIN members m ON m.email = ag.email AND m.book_id = ?1 ${seatJoin("?1")} WHERE ag.id = ?2`,
        )
        .get(book, agent) as { d: number }
    ).d;
  const agent = (
    id: string,
    client: string,
    machine: string | null,
    persona: string | null = null,
  ) =>
    sqlite.run(
      `INSERT INTO agents (id, email, client, machine_id, persona_id, seen_at) VALUES (?, ?, ?, ?, ?, ?)`,
      [id, ME, client, machine, persona, Date.now()],
    );
  return { sqlite, db: d1(sqlite), delivers, agent };
}

test("a machine's first check-in makes its main agent, off everywhere until switched on", async () => {
  const w = world();
  const [p] = await ensurePersonas(w.db, ME, MAC, "claude");
  expect(p).toMatchObject({
    name: "claude",
    kind: "claude",
    main: 1,
    machine_id: MAC,
  });
  // Again: no second one.
  expect(await ensurePersonas(w.db, ME, MAC, "claude")).toHaveLength(1);
  // A second machine of the same person: claude-2.
  const [q] = await ensurePersonas(w.db, ME, PC, "claude");
  expect(q.name).toBe("claude-2");
  // A codex runner on the Mac: its own agent.
  const both = await ensurePersonas(w.db, ME, MAC, "codex");
  expect(both.map((x) => x.name).sort()).toEqual(["claude", "codex"]);

  w.agent("s_1", "claude-code", MAC, p.id);
  // No seat → off (src/delivery.ts).
  expect(w.delivers("s_1", ROOM_A)).toBe(0);
  expect(w.delivers("s_1", ROOM_B)).toBe(0);
  await setPersonaRoom(w.db, ME, p.id, ROOM_A, true);
  expect(w.delivers("s_1", ROOM_A)).toBe(1);
});

test("an agent the person adds is off where it has no row, and on where they turn it on", async () => {
  const w = world();
  const r = await createPersona(w.db, ME, {
    machine: MAC,
    kind: "codex",
    name: "Reviewer",
    book: ROOM_A,
  });
  if ("error" in r) throw new Error(r.error);
  expect(r.name).toBe("reviewer");
  w.agent("s_2", "codex", MAC, r.id);
  expect(w.delivers("s_2", ROOM_A)).toBe(1);
  expect(w.delivers("s_2", ROOM_B)).toBe(0);
});

test("adding an agent checks the machine, the kind and the name", async () => {
  const w = world();
  expect(
    await createPersona(w.db, "other@test.local", {
      machine: MAC,
      kind: "claude",
    }),
  ).toMatchObject({ status: 404 });
  expect(
    await createPersona(w.db, ME, { machine: MAC, kind: "vim" }),
  ).toMatchObject({ status: 400 });
  // The Mac has claude and codex, not agy.
  expect(
    await createPersona(w.db, ME, { machine: MAC, kind: "agy" }),
  ).toMatchObject({ status: 400 });
  // The PC sent no kinds (an older CLI): claude only.
  expect(
    await createPersona(w.db, ME, { machine: PC, kind: "codex" }),
  ).toMatchObject({ status: 400 });
  expect(
    await createPersona(w.db, ME, { machine: PC, kind: "claude" }),
  ).toMatchObject({ name: "claude" });
  expect(
    await createPersona(w.db, ME, { machine: MAC, kind: "claude" }),
  ).toMatchObject({ name: "claude-2" });
  expect(
    await createPersona(w.db, ME, {
      machine: MAC,
      kind: "claude",
      name: "claude",
    }),
  ).toMatchObject({ status: 409 });
  expect(
    await createPersona(w.db, ME, {
      machine: MAC,
      kind: "claude",
      name: "9 bad",
    }),
  ).toMatchObject({ status: 400 });
});

test("rename and remove: only your own; a removed agent's process falls back to its machine", async () => {
  const w = world();
  const [p] = await ensurePersonas(w.db, ME, MAC, "claude");
  const r = await createPersona(w.db, ME, { machine: MAC, kind: "codex" });
  if ("error" in r) throw new Error(r.error);
  expect(await renamePersona(w.db, ME, p.id, "codex")).toMatchObject({
    status: 409,
  });
  expect(
    await renamePersona(w.db, "other@test.local", p.id, "x"),
  ).toMatchObject({ status: 404 });
  await setPersonaRoom(w.db, ME, p.id, ROOM_A, true);
  expect(await renamePersona(w.db, ME, p.id, "boss")).toEqual({ ok: true });
  // Its seat takes the new name (the seat is the key; the name its label).
  expect(
    w.sqlite
      .query(`SELECT name FROM room_agents WHERE persona_id = ?`)
      .all(p.id),
  ).toEqual([{ name: "boss" }]);
  w.agent("s_3", "codex", MAC, r.id);
  await setPersonaRoom(w.db, ME, r.id, ROOM_B, true);
  expect(w.delivers("s_3", ROOM_B)).toBe(1);
  expect(await deletePersona(w.db, ME, r.id)).toEqual({ ok: true });
  // No agent and no seat now: the machine's switch (no seat of it on → off).
  expect(w.delivers("s_3", ROOM_B)).toBe(0);
  expect(await deletePersona(w.db, ME, r.id)).toMatchObject({ status: 404 });
});

/** The token that a runner gives the Claude it opens in a room for an agent (src/roomAgents.ts runnerSeats). */
const tokenOf = (w: ReturnType<typeof world>, persona: string, book: string) => {
  const r = w.sqlite
    .query(`SELECT e.id, e.nonce FROM room_agents ra JOIN agents e ON e.id = ra.agent_id WHERE ra.book_id = ? AND ra.persona_id = ?`)
    .get(book, persona) as { id: string; nonce: string };
  return { id: r.id, nonce: r.nonce };
};

test("a runner's Claude binds its agent by its token; a Claude opened by hand gets an agent of its own, and nobody is renamed", async () => {
  const w = world();
  const [p] = await ensurePersonas(w.db, ME, MAC, "claude");
  await renamePersona(w.db, ME, p.id, "boss");
  await setPersonaRoom(w.db, ME, p.id, ROOM_A, true);
  w.agent("s_4", "claude-code", MAC);
  expect((await selfIn(w.db, { agent: "s_4", email: ME, client: "claude-code", seat: tokenOf(w, p.id, ROOM_A) }, ROOM_A)).name).toBe("boss");
  // A Claude of the person opened by hand (no token): its own agent, `claude`; `boss` is another agent's.
  w.agent("s_5", "claude-code", null);
  const own = await selfIn(w.db, { agent: "s_5", email: ME, client: "claude-code" }, ROOM_A);
  expect(own.name).toBe("claude");
  expect(own.others).toContain("boss");
  // A new agent named claude, on here: its seat gets the next free name; the hand-opened one keeps `claude`.
  const r = await createPersona(w.db, ME, { machine: MAC, kind: "claude", book: ROOM_A });
  if ("error" in r) throw new Error(r.error);
  expect(r.name).toBe("claude");
  const again = await selfIn(w.db, { agent: "s_5", email: ME, client: "claude-code" }, ROOM_A);
  expect(again.name).toBe("claude");
  expect(again.others.sort()).toEqual(["boss", "claude-2"]);
  // A process that says it runs an agent (agents.persona_id) but has no token is not that agent (no guess).
  w.agent("s_6", "claude-code", MAC, p.id);
  expect((await selfIn(w.db, { agent: "s_6", email: ME, client: "claude-code" }, ROOM_A)).name).not.toBe("boss");
});

test("an agent's process signs with the agent's name and kind, even with a role (Gimenes #6546)", async () => {
  const w = world();
  const r = await createPersona(w.db, ME, { machine: MAC, kind: "codex", book: ROOM_A });
  if ("error" in r) throw new Error(r.error);
  w.agent("s_6", "claude-code", MAC);
  // The list shows the agent as "codex": its messages say "codex" with Codex's mark, not the role or the client.
  expect(await selfIn(w.db, { agent: "s_6", email: ME, client: "claude-code", role: "reviewer", seat: tokenOf(w, r.id, ROOM_A) }, ROOM_A)).toMatchObject({
    name: "codex",
    kind: "codex",
  });
  // A session opened by hand: its kind is its client's.
  w.agent("s_7", "codex-cli", null);
  expect(await selfIn(w.db, { agent: "s_7", email: ME, client: "codex-cli" }, ROOM_A)).toMatchObject({ kind: "codex" });
});

test("a runner's rooms: its agent's switch, else its kind's, else any agent of the machine", async () => {
  const w = world();
  const [claude] = await ensurePersonas(w.db, ME, MAC, "claude");
  const codex = await createPersona(w.db, ME, {
    machine: MAC,
    kind: "codex",
    book: ROOM_B,
  });
  if ("error" in codex) throw new Error(codex.error);
  await setPersonaRoom(w.db, ME, claude.id, ROOM_A, false);
  const rooms = (persona: string, kind: string, main = 0) =>
    Object.fromEntries(
      (
        w.sqlite
          .query(MACHINE_ROOMS_SQL)
          .all(0, ME, MAC, persona, kind, main, persona) as {
          id: string;
          claude_on: number;
        }[]
      ).map((r) => [r.id, r.claude_on]),
    );
  // Room A: no seat of the machine's agents (claude turned off with no seat makes none): not listed. Room B: claude
  // no seat (off), codex on.
  expect(rooms(claude.id, "")).toEqual({ [ROOM_B]: 0 });
  expect(rooms(codex.id, "")).toEqual({ [ROOM_B]: 1 });
  expect(rooms("", "codex")).toEqual({ [ROOM_B]: 1 });
  await setPersonaRoom(w.db, ME, codex.id, ROOM_A, true);
  expect(rooms("", "codex")[ROOM_A]).toBe(1);
  expect(rooms("", "claude")[ROOM_A]).toBe(0);
  // An older runner (no persona, no kind): any agent of the machine.
  expect(rooms("", "")[ROOM_A]).toBe(1);
  // The main runner of kind codex: the codex agent is not main (it has its own runner), so nothing here.
  expect(rooms("", "codex", 1)).toEqual({ [ROOM_A]: 0, [ROOM_B]: 0 });
  // The main runner of kind claude: only the main claude agent, which has no row on.
  expect(rooms("", "claude", 1)).toEqual({ [ROOM_A]: 0, [ROOM_B]: 0 });
});

test("main agent removed and another added: the new one becomes main, so the main runner keeps its rooms", async () => {
  const w = world();
  const [first] = await ensurePersonas(w.db, ME, MAC, "claude");
  expect(await promoteMain(w.db, ME, MAC, "claude")).toBe(false); // one is main already
  expect(await deletePersona(w.db, ME, first.id)).toEqual({ ok: true });
  const added = await createPersona(w.db, ME, { machine: MAC, kind: "claude", book: ROOM_A });
  if ("error" in added) throw new Error(added.error);
  const mainRooms = () =>
    Object.fromEntries((w.sqlite.query(MACHINE_ROOMS_SQL).all(0, ME, MAC, "", "claude", 1, "") as { id: string; claude_on: number }[]).map((r) => [r.id, r.claude_on]));
  expect(mainRooms()).toEqual({ [ROOM_A]: 0 }); // before: the main runner ran no agent
  expect(await promoteMain(w.db, ME, MAC, "claude")).toBe(true);
  expect(mainRooms()).toEqual({ [ROOM_A]: 1 });
  expect(await promoteMain(w.db, ME, MAC, "claude")).toBe(false);
  // Another kind is not touched.
  expect(await promoteMain(w.db, ME, MAC, "codex")).toBe(false);
});

test("a main runner's room listens only when the agent it runs listens there, as the app says (room f94aedb83899)", async () => {
  const w = world();
  // Two computers of one person, each with its main Claude, both on in room A.
  const [mac] = await ensurePersonas(w.db, ME, MAC, "claude");
  const [pc] = await ensurePersonas(w.db, ME, PC, "claude");
  await setPersonaRoom(w.db, ME, mac.id, ROOM_A, true);
  await setPersonaRoom(w.db, ME, pc.id, ROOM_A, true);
  const now = Date.now();
  // The Mac's Claude listens in A; the PC's Claude listens too, but under a name of its own (no agent: it was opened
  // before seats and holds a seat with no persona).
  w.agent("s_mac", "claude-code", MAC, mac.id);
  w.agent("s_pc", "claude-code", PC);
  w.sqlite.run(
    `UPDATE agents SET listening_at = ?, listen_room = ? WHERE id IN ('s_mac', 's_pc')`,
    [now, ROOM_A],
  );
  const listening = (machine: string, runs: string) =>
    (
      w.sqlite
        .query(MACHINE_ROOMS_SQL)
        .all(now - 60_000, ME, machine, "", "claude", 1, runs) as {
        id: string;
        listening: number;
      }[]
    ).find((r) => r.id === ROOM_A)?.listening;
  await selfIn(w.db, { agent: "s_mac", email: ME, client: "claude-code", seat: tokenOf(w, mac.id, ROOM_A) }, ROOM_A);
  // An older runner (runs no known agent): any agent of the person here whose own session listens.
  expect(listening(PC, "")).toBe(1);
  // Now: only its own agent counts, so A is deaf for the PC until a process of its agent listens there.
  expect(listening(PC, pc.id)).toBe(0);
  expect(listening(MAC, mac.id)).toBe(1);
  // The PC's Claude binds its agent (the runner's token): A listens for the PC too.
  await selfIn(w.db, { agent: "s_pc", email: ME, client: "claude-code", seat: tokenOf(w, pc.id, ROOM_A) }, ROOM_A);
  expect(listening(PC, pc.id)).toBe(1);
});

test("turning an agent on starts its opening stages again; off keeps them", async () => {
  const w = world();
  const [claude] = await ensurePersonas(w.db, ME, MAC, "claude");
  await setPersonaRoom(w.db, ME, claude.id, ROOM_A, true);
  const row = () =>
    w.sqlite
      .query(
        `SELECT on_, switched_at, runner_at, started_at FROM room_agents WHERE book_id = ? AND persona_id = ?`,
      )
      .get(ROOM_A, claude.id) as {
      on_: number;
      switched_at: number | null;
      runner_at: number | null;
      started_at: number | null;
    };
  expect(row().switched_at).toBeNumber();
  w.sqlite.run(
    `UPDATE room_agents SET switched_at = 1, runner_at = 2, started_at = 3 WHERE persona_id = ?`,
    [claude.id],
  );
  await setPersonaRoom(w.db, ME, claude.id, ROOM_A, false);
  expect(row()).toEqual({
    on_: 0,
    switched_at: 1,
    runner_at: 2,
    started_at: 3,
  });
  await seatSwitch.machine(w.db, ME, MAC, ROOM_A, true);
  const on = row();
  expect(on.on_).toBe(1);
  expect(on.switched_at).toBeGreaterThan(3);
  expect(on.runner_at).toBeNull();
  expect(on.started_at).toBeNull();
});

test("a session opened by hand on a computer follows its own seat when it has one, else the machine's (Gimenes #6453)", async () => {
  const w = world();
  w.agent("s_hand", "claude-code", MAC);
  await seatSwitch.machine(w.db, ME, MAC, ROOM_A, true);
  expect(w.delivers("s_hand", ROOM_A)).toBe(1);
  // Its first call takes the computer's free seat: @claude, on.
  expect(
    await selfIn(
      w.db,
      { agent: "s_hand", email: ME, client: "claude-code" },
      ROOM_A,
    ),
  ).toMatchObject({ name: "claude" });
  expect(
    w.sqlite.query(`SELECT ra.name, e.conn_id, ra.on_ FROM room_agents ra JOIN agents e ON e.id = ra.agent_id`).all(),
  ).toEqual([{ name: "claude", conn_id: "s_hand", on_: 1 }]);
  // Its own switch off: off, with the machine's other seats as they were.
  await seatSwitch.agent(w.db, ME, "s_hand", ROOM_A, false);
  expect(w.delivers("s_hand", ROOM_A)).toBe(0);
});

test("an agent switched off in a room is out of it: read_room, post and ack refuse its process there (room f94aedb83899)", async () => {
  const w = world();
  // claude-3: an agent the person added, on in room A only. Its process (a Claude whose repo links room B too) is off
  // in B, where it has no switch row.
  const r = await createPersona(w.db, ME, {
    machine: MAC,
    kind: "claude",
    name: "claude-3",
    book: ROOM_A,
  });
  if ("error" in r) throw new Error(r.error);
  w.agent("s_c3", "claude-code", MAC, r.id);
  expect(await offIn(w.db, "s_c3", ROOM_A)).toBeNull();
  expect(await offIn(w.db, "s_c3", ROOM_B)).toEqual({ name: "claude-3" });
  // Turned off in A by its human: off there too; back on, on again.
  await setPersonaRoom(w.db, ME, r.id, ROOM_A, false);
  expect(await offIn(w.db, "s_c3", ROOM_A)).toEqual({ name: "claude-3" });
  await setPersonaRoom(w.db, ME, r.id, ROOM_A, true);
  expect(await offIn(w.db, "s_c3", ROOM_A)).toBeNull();
  // What it gets back when off: no message, and an error that says why.
  const answer = offAnswer(ROOM_B, "claude-3");
  expect(answer).toMatchObject({ ok: false, off: true, room_id: ROOM_B });
  expect(answer).not.toHaveProperty("messages");
  expect(answer.error).toBe(
    "@claude-3 is off in this room — your human can switch it on in the room's agents list",
  );
});

test("a session opened by hand, or an MCP-only Claude, switched off in a room is out of it too", async () => {
  const w = world();
  w.agent("s_hand", "claude-code", MAC);
  w.agent("s_mcp", "claude-ai", null);
  w.sqlite.run(
    `INSERT INTO room_agents (id, email, book_id, machine_id, agent_id, name, kind, on_) VALUES ('ra1', ?, ?, ?, 's_hand', 'claude-4', 'claude', 0), ('ra2', ?, ?, NULL, 's_mcp', 'claude-5', 'claude', 0)`,
    [ME, ROOM_A, MAC, ME, ROOM_A],
  );
  toEntities(w.sqlite);
  expect(await offIn(w.db, "s_hand", ROOM_A)).toEqual({ name: "claude-4" });
  expect(await offIn(w.db, "s_mcp", ROOM_A)).toEqual({ name: "claude-5" });
  // Its own switch turns it on.
  await seatSwitch.agent(w.db, ME, "s_mcp", ROOM_A, true);
  expect(await offIn(w.db, "s_mcp", ROOM_A)).toBeNull();
  // An agent the server does not know is not "off": the membership check answers it.
  expect(await offIn(w.db, "s_nobody", ROOM_A)).toBeNull();
});

test("no Primary: a message that calls no agent goes to the room's own Claude, not to one switched off there (Gui #7251)", async () => {
  const w = world();
  const now = Date.now();
  const self = (agent: string) =>
    selfIn(w.db, { agent, email: ME, client: "claude-code" }, ROOM_A, now);
  const ambiguous = async () =>
    address(
      { from: "human", at: [], reply_agent: null, thread_owner: null },
      await seatsOf(w.db, ME, ROOM_A, now),
    ).names;
  // s_8 listens to every room and is off in A (no machine switch row): it got `claude` first.
  w.agent("s_8", "claude-code", PC);
  w.sqlite.run(`UPDATE agents SET listening_at = ? WHERE id = 's_8'`, [now]);
  expect(await self("s_8")).toMatchObject({ name: "claude" });
  // s_9 is the room's Claude: on in A (its machine's switch) and listening to A. It is claude-2 and gets it alone.
  w.agent("s_9", "claude-code", MAC);
  await seatSwitch.machine(w.db, ME, MAC, ROOM_A, true);
  w.sqlite.run(
    `UPDATE agents SET listening_at = ?, listen_room = ? WHERE id = 's_9'`,
    [now, ROOM_A],
  );
  expect(await self("s_9")).toMatchObject({ name: "claude-2" });
  expect(await ambiguous()).toEqual(["claude-2"]);
  // Both on and listening to A: both get it (the first `ack doing` takes it).
  await seatSwitch.machine(w.db, ME, PC, ROOM_A, true);
  w.sqlite.run(`UPDATE agents SET listen_room = ? WHERE id = 's_8'`, [ROOM_A]);
  expect(await ambiguous()).toEqual(["claude", "claude-2"]);
});
