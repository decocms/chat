// No seat = off (src/delivery.ts, Gimenes 29/11/2026): running the CLI only makes a computer a possible target;
// rooms (new, joined, DMs, started from text) start with no agent on; the human turns agents on per room and per
// machine, and every switch writes the seats (room_agents.on_, msg 7268 PR 5). The one-time migration
// (AGENTS_DEFAULT_OFF) kept every room that was on, in the old tables. D1 is a bun:sqlite stand-in.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import {
  AGENTS_DEFAULT_OFF,
  LEGACY_DELIVERS,
  legacyJoins,
  OffRoom,
  offAnswer,
  offIn,
  seatJoin,
  seatOn,
} from "../src/delivery";
import {
  ensurePersonas,
  MACHINE_ROOMS_SQL,
  setPersonaRoom,
} from "../src/personas";
import {
  ROOM_AGENTS_BACKFILL,
  ROOM_AGENTS_SCHEMA,
  ROOM_AGENTS_SWITCHES,
} from "../src/roomAgents";
import { seatSwitch } from "../src/seatSwitch";
import { entityColumns, toEntities } from "./agentEntityFixture";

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
      for (const s of sts) await s.run();
    },
  } as unknown as D1Database;
}

const ME = "me@test.local";
const MAC = `m_${"a".repeat(32)}`;
const PC = `m_${"b".repeat(32)}`;
const OLD = "roomoldon000"; // pressed "Ligar Claude" before (claude_on = 1)
const QUIET = "roomquiet000"; // never touched (claude_on NULL)
const SHUT = "roomshut0000"; // "Desligar" (claude_on = 0)

function world() {
  const sqlite = new Database(":memory:");
  for (const q of [
    `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, role TEXT, machine_id TEXT, persona_id TEXT, listening_at INTEGER, listen_room TEXT, seen_at INTEGER)`,
    `CREATE TABLE members (book_id TEXT, email TEXT, claude_on INTEGER, archived_at INTEGER, position INTEGER, PRIMARY KEY (book_id, email))`,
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
  sqlite.run(`INSERT INTO machines VALUES (?, ?, 'mac', 'app', NULL, 1, 1)`, [
    MAC,
    ME,
  ]);
  // A room the person is in, as createBook, joinRoom and openDm leave it: claude_on NULL.
  const join = (book: string, claudeOn: number | null = null) => {
    sqlite.run(`INSERT OR IGNORE INTO books VALUES (?, ?, ?)`, [
      book,
      book,
      Date.now(),
    ]);
    sqlite.run(
      `INSERT INTO members (book_id, email, claude_on) VALUES (?, ?, ?)`,
      [book, ME, claudeOn],
    );
  };
  const agent = (
    id: string,
    client: string,
    machine: string | null,
    persona: string | null = null,
    seen = Date.now(),
  ) =>
    sqlite.run(
      `INSERT INTO agents (id, email, client, machine_id, persona_id, seen_at) VALUES (?, ?, ?, ?, ?, ?)`,
      [id, ME, client, machine, persona, seen],
    );
  const deliversWith =
    (sql: string, joins: (b: string) => string) => (id: string, book: string) =>
      (
        sqlite
          .query(
            `SELECT ${sql} AS d FROM agents ag JOIN members m ON m.email = ag.email AND m.book_id = ?1 ${joins("?1")} WHERE ag.id = ?2`,
          )
          .get(book, id) as { d: number }
      ).d;
  const db = d1(sqlite);
  const run = (qs: string[], ...binds: unknown[]) =>
    qs.forEach((q) =>
      sqlite.query(q).run(...((q.includes("?") ? binds : []) as never[])),
    );
  return {
    sqlite,
    db,
    join,
    agent,
    delivers: deliversWith(seatOn("?1"), seatJoin),
    legacy: deliversWith(LEGACY_DELIVERS, legacyJoins),
    oldDelivers: deliversWith(OLD_DELIVERS, legacyJoins),
    run,
  };
}

// The switches before this change, to check that the migration keeps what was on.
const OLD_PERSONA_ON = `coalesce(pr.on_, CASE WHEN p.main = 1 THEN coalesce(m.claude_on, 1) ELSE 0 END)`;
const OLD_DELIVERS = `(CASE WHEN p.id IS NOT NULL THEN ${OLD_PERSONA_ON}
  WHEN ag.machine_id LIKE 'sb!_%' ESCAPE '!' THEN coalesce(mr.on_, 1)
  WHEN dr.delivery IS NOT NULL THEN dr.delivery
  WHEN ag.machine_id IS NOT NULL THEN coalesce(mr.on_, m.claude_on, 1)
  ELSE coalesce(dr.delivery, 1) END)`;

test("a computer that runs the CLI is only a possible target: its agent is on nowhere until switched on", async () => {
  const w = world();
  w.join(QUIET);
  w.join(OLD, 1);
  const [p] = await ensurePersonas(w.db, ME, PC, "claude");
  w.agent("s_run", "claude-code", PC, p.id);
  expect(w.delivers("s_run", QUIET)).toBe(0);
  expect(w.delivers("s_run", OLD)).toBe(0);
  // The runner opens nothing.
  const rooms = w.sqlite
    .query(MACHINE_ROOMS_SQL)
    .all(0, ME, PC, p.id, "", 0, p.id) as { claude_on: number }[];
  expect(rooms.every((r) => !r.claude_on)).toBe(true);
  expect(await offIn(w.db, "s_run", QUIET)).toEqual({ name: "claude" });
});

test("the switch is per room and per machine", async () => {
  const w = world();
  w.join(QUIET);
  w.join(SHUT);
  const [mac] = await ensurePersonas(w.db, ME, MAC, "claude");
  const [pc] = await ensurePersonas(w.db, ME, PC, "claude");
  w.agent("s_mac", "claude-code", MAC, mac.id);
  w.agent("s_pc", "claude-code", PC, pc.id);
  await setPersonaRoom(w.db, ME, mac.id, QUIET, true);
  expect(w.delivers("s_mac", QUIET)).toBe(1);
  expect(w.delivers("s_mac", SHUT)).toBe(0);
  expect(w.delivers("s_pc", QUIET)).toBe(0);
});

test("a new room, a joined room, a DM and a room started from text start with no agent on", () => {
  const w = world();
  w.agent("s_hand", "claude-code", MAC);
  w.agent("s_mcp", "claude-ai", null);
  w.agent("s_sb", "claude-code", "sb_x");
  // createBook, joinRoom, openDm and startRoom all leave members.claude_on NULL (startRoom no longer sets it).
  for (const room of [
    "roomnew00000",
    "roomjoined00",
    "dm_a_b000000",
    "roomstarted0",
  ]) {
    w.join(room);
    expect(w.delivers("s_hand", room)).toBe(0);
    expect(w.delivers("s_mcp", room)).toBe(0);
    // Your own sandbox is made in a room on purpose: on there.
    expect(w.delivers("s_sb", room)).toBe(1);
  }
});

test("a session opened by hand is off until its human switches it (or its machine) on", async () => {
  const w = world();
  w.join(QUIET);
  w.join(OLD, 1);
  w.agent("s_hand", "claude-code", MAC);
  // Not even "Ligar Claude" pressed before (claude_on = 1) counts as a default now.
  expect(w.delivers("s_hand", OLD)).toBe(0);
  expect(w.delivers("s_hand", QUIET)).toBe(0);
  // Its own switch: its seat.
  await seatSwitch.agent(w.db, ME, "s_hand", QUIET, true);
  expect(w.delivers("s_hand", QUIET)).toBe(1);
  expect(
    w.sqlite
      .query(`SELECT ra.name, e.conn_id, ra.on_ FROM room_agents ra JOIN agents e ON e.id = ra.agent_id WHERE ra.book_id = ?`)
      .all(QUIET),
  ).toEqual([{ name: "claude", conn_id: "s_hand", on_: 1 }]);
  // Its machine switched on in a room covers it there (it has no seat there yet). The old tables stay untouched.
  await seatSwitch.machine(w.db, ME, MAC, OLD, true);
  expect(w.delivers("s_hand", OLD)).toBe(1);
  // And off again: every seat on that machine.
  await seatSwitch.machine(w.db, ME, MAC, QUIET, false);
  expect(w.delivers("s_hand", QUIET)).toBe(0);
  for (const t of ["machine_rooms", "agent_rooms", "persona_rooms"])
    expect(w.sqlite.query(`SELECT count(*) AS n FROM ${t}`).get()).toEqual({
      n: 0,
    });
});

test("an MCP-only client (no machine) is refused until switched on, and its next session keeps the switch", async () => {
  const w = world();
  w.join(QUIET);
  w.agent("s_web1", "claude-ai", null);
  const off = await offIn(w.db, "s_web1", QUIET);
  expect(off).toEqual({ name: null });
  const answer = offAnswer(QUIET, off!.name);
  expect(answer).toMatchObject({ ok: false, off: true, room_id: QUIET });
  expect(answer.error).toBe(
    "this agent is off in this room — your human can switch it on in the room's agents list",
  );
  // The room tools throw this; the MCP handler answers offAnswer.
  expect(new OffRoom(QUIET, "claude-2").message).toBe(
    "@claude-2 is off in this room — your human can switch it on in the room's agents list",
  );
  await seatSwitch.agent(w.db, ME, "s_web1", QUIET, true);
  expect(await offIn(w.db, "s_web1", QUIET)).toBeNull();
  // A new conversation of the same kind (no machine): on where the last one was, until it has its own seat.
  w.agent("s_web2", "claude-ai", null);
  expect(w.delivers("s_web2", QUIET)).toBe(1);
  // Another kind takes nothing.
  w.agent("s_codex", "codex-web", null);
  expect(w.delivers("s_codex", QUIET)).toBe(0);
  // The newest seat's switch wins: turned off in s_web2, the next one is off.
  await seatSwitch.agent(w.db, ME, "s_web2", QUIET, false);
  w.sqlite.run(
    `UPDATE agents SET started_at = started_at + 1000 WHERE conn_id = 's_web2'`,
  );
  w.agent("s_web3", "claude-ai", null);
  expect(w.delivers("s_web3", QUIET)).toBe(0);
});

test("Ligar Claude and switch_claude switch the main agents' seats and the sessions opened by hand", async () => {
  const w = world();
  w.join(QUIET);
  const [p] = await ensurePersonas(w.db, ME, MAC, "claude");
  w.agent("s_run", "claude-code", MAC, p.id);
  w.agent("s_hand", "claude-code", MAC);
  await seatSwitch.mine(w.db, ME, QUIET, true);
  expect(w.delivers("s_run", QUIET)).toBe(1);
  expect(w.delivers("s_hand", QUIET)).toBe(1);
  // The runner opens its agent there now.
  expect(
    w.sqlite.query(MACHINE_ROOMS_SQL).all(0, ME, MAC, p.id, "", 0, p.id),
  ).toMatchObject([{ id: QUIET, claude_on: 1 }]);
  await seatSwitch.mine(w.db, ME, QUIET, false);
  expect(w.delivers("s_run", QUIET)).toBe(0);
  expect(w.delivers("s_hand", QUIET)).toBe(0);
});

test("Ligar Claude on a computer with no agent (CLI only) turns on the sessions opened by hand there", async () => {
  const w = world();
  w.join(QUIET);
  w.agent("s_hand", "claude-code", MAC);
  w.sqlite.run(`UPDATE machines SET seen_at = ?`, [Date.now()]);
  await seatSwitch.mine(w.db, ME, QUIET, true);
  expect(w.delivers("s_hand", QUIET)).toBe(1);
  // A free seat on that computer keeps the switch (its first call takes it, scripts/personas.test.ts).
  expect(
    w.sqlite.query(`SELECT name, machine_id, on_ FROM room_agents`).all(),
  ).toEqual([{ name: "claude", machine_id: MAC, on_: 1 }]);
});

test("the migration keeps every room that was on, opens no new Claude, and runs safely twice", async () => {
  const w = world();
  w.join(OLD, 1);
  w.join(QUIET);
  w.join(SHUT, 0);
  // A main agent on the Mac and an added agent, both with no rows.
  w.sqlite.run(
    `INSERT INTO agent_personas VALUES ('p_main', ?, 'claude', ?, 'claude', 1, 1), ('p_add', ?, 'codex', ?, 'codex', 0, 2)`,
    [ME, MAC, ME, MAC],
  );
  w.agent("s_main", "claude-code", MAC, "p_main");
  w.agent("s_add", "codex", MAC, "p_add");
  w.agent("s_hand", "claude-code", MAC);
  // A CLI-only computer known only from its agents (no machines row).
  w.agent("s_pc", "claude-code", PC);
  w.agent("s_mcp", "claude-ai", null);
  w.agent("s_mcp_named", "claude-ai", null);
  w.sqlite.run(
    `INSERT INTO agent_rooms (agent, book_id, delivery, name) VALUES ('s_mcp_named', ?, NULL, 'claude-5'), ('s_mcp', ?, 0, NULL)`,
    [QUIET, SHUT],
  );
  w.agent("s_mcp_old", "claude-ai", null, null, Date.now() - 40 * 864e5);
  w.agent("s_sb", "claude-code", "sb_x");
  const pairs = [
    "s_main",
    "s_add",
    "s_hand",
    "s_pc",
    "s_mcp",
    "s_mcp_named",
    "s_sb",
  ].flatMap((a) => [OLD, QUIET, SHUT].map((b) => [a, b] as const));
  const before = pairs.map(([a, b]) => w.oldDelivers(a, b));
  const migrate = () => w.run(AGENTS_DEFAULT_OFF, Date.now() - 30 * 864e5);
  migrate();
  const after = pairs.map(([a, b]) => w.legacy(a, b));
  pairs.forEach(([a, b], i) => {
    // The one change: the main agent in a room where "Ligar Claude" was never pressed. No Claude ran there for it (the
    // runner did not list the room), and a row would open one in every room of the person.
    const expected = a === "s_main" && b === QUIET ? 0 : before[i];
    expect([a, b, after[i]]).toEqual([a, b, expected]);
  });
  // An MCP session not seen for 30 days gets nothing.
  expect(w.legacy("s_mcp_old", QUIET)).toBe(0);
  // Turned off by hand after the migration, then the migration again: it stays off.
  w.sqlite.run(
    `UPDATE machine_rooms SET on_ = 0 WHERE machine_id = ? AND book_id = ?`,
    [MAC, QUIET],
  );
  migrate();
  expect(w.legacy("s_hand", QUIET)).toBe(0);
});

test("the switches move to the seats once (msg 7268 PR 5): a computer or an MCP client on in a room keeps its sessions on", () => {
  const w = world();
  w.join(OLD, 1);
  w.join(QUIET);
  w.join(SHUT, 0);
  w.sqlite.run(`UPDATE machines SET seen_at = ?`, [Date.now()]);
  w.agent("s_hand", "claude-code", MAC);
  w.agent("s_web", "claude-ai", null);
  w.agent("s_codex", "codex-web", null);
  // The old switches: the Mac on in OLD and QUIET, off in SHUT; the Claude.ai session on in QUIET only. A seat
  // called claude already exists in QUIET (another agent of the person), so the Mac's free seat is claude-2 there.
  w.sqlite.run(
    `INSERT INTO machine_rooms VALUES (?, ?, 1), (?, ?, 1), (?, ?, 0)`,
    [MAC, OLD, MAC, QUIET, MAC, SHUT],
  );
  w.sqlite.run(
    `INSERT INTO agent_rooms (agent, book_id, delivery) VALUES ('s_web', ?, 1)`,
    [QUIET],
  );
  w.sqlite.run(
    `INSERT INTO room_agents (id, email, book_id, machine_id, name, kind, on_) VALUES ('ra0', ?, ?, ?, 'claude', 'claude', 0)`,
    [ME, QUIET, PC],
  );
  const legacy = ["s_hand", "s_web", "s_codex"].flatMap((a) =>
    [OLD, QUIET, SHUT].map((b) => w.legacy(a, b)),
  );
  const move = () => {
    w.run(ROOM_AGENTS_BACKFILL, Date.now() - 3 * 864e5);
    w.run(ROOM_AGENTS_SWITCHES.machines, Date.now() - 14 * 864e5);
    w.run(ROOM_AGENTS_SWITCHES.sessions, Date.now() - 30 * 864e5);
  };
  move();
  // Every session follows the seats now, with the same switch as the old tables gave it.
  expect(
    ["s_hand", "s_web", "s_codex"].flatMap((a) =>
      [OLD, QUIET, SHUT].map((b) => w.delivers(a, b)),
    ),
  ).toEqual(legacy);
  expect(legacy).toEqual([1, 1, 0, 0, 1, 0, 0, 0, 0]);
  const seats = () =>
    w.sqlite
      .query(
        `SELECT book_id, machine_id, name, on_ FROM room_agents WHERE id != 'ra0' ORDER BY book_id, name`,
      )
      .all();
  expect(seats()).toEqual([
    { book_id: OLD, machine_id: MAC, name: "claude", on_: 1 },
    { book_id: QUIET, machine_id: MAC, name: "claude-2", on_: 1 },
    { book_id: QUIET, machine_id: null, name: "claude-3", on_: 1 },
  ]);
  // Again: no change.
  move();
  expect(seats()).toHaveLength(3);
});
