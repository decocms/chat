// Room agents in shadow mode (src/roomAgents.ts, msg 7268 PR 1): selfIn writes each agent's seat with the atomic
// claim, the backfill makes the seats of today's names and switches, and x-deco-chat-session is kept only for its own
// agent. D1 is a bun:sqlite stand-in; a batch is one transaction, as in D1.
import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { expect, mock, test } from "bun:test";
import {
  claimSeat,
  ROOM_AGENTS_BACKFILL,
  ROOM_AGENTS_SCHEMA,
  SEAT_LEASE,
  type SeatClaim,
  sessionOf,
} from "../src/roomAgents";
import { NAME_KEEP } from "../shared/agentNames";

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
const MAC = `m_${"a".repeat(32)}`;
const ROOM = "roomaaaaaaaa";
const ROOM_B = "roombbbbbbbb";

function world() {
  const sqlite = new Database(":memory:");
  for (const q of [
    `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, role TEXT, machine_id TEXT, persona_id TEXT, listening_at INTEGER, listen_room TEXT, seen_at INTEGER)`,
    `CREATE TABLE members (book_id TEXT, email TEXT, claude_on INTEGER, PRIMARY KEY (book_id, email))`,
    `CREATE TABLE machine_rooms (machine_id TEXT, book_id TEXT, on_ INTEGER, PRIMARY KEY (machine_id, book_id))`,
    `CREATE TABLE agent_rooms (agent TEXT, book_id TEXT, delivery INTEGER, name TEXT, PRIMARY KEY (agent, book_id))`,
    `CREATE TABLE agent_personas (id TEXT PRIMARY KEY, email TEXT, name TEXT, machine_id TEXT, kind TEXT, main INTEGER, created_at INTEGER)`,
    `CREATE UNIQUE INDEX agent_personas_name ON agent_personas (email, name)`,
    `CREATE TABLE persona_rooms (persona_id TEXT, book_id TEXT, on_ INTEGER, PRIMARY KEY (persona_id, book_id))`,
    ...ROOM_AGENTS_SCHEMA,
  ])
    sqlite.run(q);
  sqlite.run(
    `INSERT INTO members (book_id, email, claude_on) VALUES (?, ?, 1), (?, ?, NULL)`,
    [ROOM, ME, ROOM_B, ME],
  );
  const agent = (
    id: string,
    client = "claude-code",
    machine: string | null = MAC,
    persona: string | null = null,
    seen = Date.now(),
  ) =>
    sqlite.run(
      `INSERT INTO agents (id, email, client, machine_id, persona_id, seen_at) VALUES (?, ?, ?, ?, ?, ?)`,
      [id, ME, client, machine, persona, seen],
    );
  const seats = (book = ROOM) =>
    sqlite
      .query(
        `SELECT name, agent_id, session_id, persona_id, on_, epoch FROM room_agents WHERE book_id = ? ORDER BY name`,
      )
      .all(book) as {
      name: string;
      agent_id: string | null;
      session_id: string | null;
      persona_id: string | null;
      on_: number;
      epoch: number;
    }[];
  return { sqlite, db: d1(sqlite), agent, seats };
}

const claim = (over: Partial<SeatClaim>): SeatClaim => ({
  email: ME,
  book: ROOM,
  name: "claude",
  agent: "s_x",
  session: null,
  persona: null,
  machine: MAC,
  kind: "claude",
  role: null,
  on: 0,
  ...over,
});

test("two agents that call at the same time get two seats with distinct names", async () => {
  const w = world();
  w.agent("s_race1");
  w.agent("s_race2");
  // Today's names (agent_rooms) do not change: shadow mode.
  const [a, b] = await Promise.all([
    selfIn(w.db, { agent: "s_race1", email: ME, client: "claude-code", session: "sess-race-1" }, ROOM),
    selfIn(w.db, { agent: "s_race2", email: ME, client: "claude-code", session: "sess-race-2" }, ROOM),
  ]);
  expect(a.name).toBe("claude");
  expect(b.name).toBe("claude");
  const rows = w.seats();
  expect(rows.map((r) => r.name)).toEqual(["claude", "claude-2"]);
  expect(new Set(rows.map((r) => r.agent_id))).toEqual(new Set(["s_race1", "s_race2"]));
  expect(new Set(rows.map((r) => r.session_id))).toEqual(new Set(["sess-race-1", "sess-race-2"]));
});

test("a contested seat: exactly one claim wins it", async () => {
  const w = world();
  const results = await Promise.all(
    ["s_c1", "s_c2", "s_c3"].map((agent, i) => claimSeat(w.db, claim({ agent, session: `sess-contest-${i}` }))),
  );
  expect(results.filter((r) => r.won)).toHaveLength(1);
  expect(results.map((r) => r.name).sort()).toEqual(["claude", "claude-2", "claude-3"]);
  // The winner holds `claude`; claiming it again keeps it (same agent, no epoch change).
  const winner = w.seats().find((r) => r.name === "claude")!;
  expect(await claimSeat(w.db, claim({ agent: winner.agent_id! }))).toEqual({ name: "claude", won: true });
  expect(w.seats().find((r) => r.name === "claude")!.epoch).toBe(0);
  // A loser asks again while the winner's lease is live: it keeps its own seat.
  const loser = results.find((r) => !r.won)!;
  const loserAgent = w.seats().find((r) => r.name === loser.name)!.agent_id!;
  expect(await claimSeat(w.db, claim({ agent: loserAgent }))).toEqual({ name: loser.name, won: false });
  expect(w.seats()).toHaveLength(3);
});

test("a stale seat is taken (epoch goes up) and the taker's old seat goes", async () => {
  const w = world();
  const t0 = Date.now() - SEAT_LEASE - 1000;
  await claimSeat(w.db, claim({ agent: "s_old", session: "sess-old" }));
  await claimSeat(w.db, claim({ agent: "s_new", session: "sess-new" }));
  expect(w.seats().map((r) => r.name)).toEqual(["claude", "claude-2"]);
  // The old session's lease ran out: the new one takes `claude`, and its `claude-2` row goes.
  w.sqlite.run(`UPDATE room_agents SET lease_at = ? WHERE agent_id = 's_old'`, [t0]);
  expect(await claimSeat(w.db, claim({ agent: "s_new", session: "sess-new" }))).toEqual({ name: "claude", won: true });
  expect(w.seats()).toEqual([
    { name: "claude", agent_id: "s_new", session_id: "sess-new", persona_id: null, on_: 0, epoch: 1 },
  ]);
});

test("an agent's seat is taken only by a process of that agent", async () => {
  const w = world();
  w.sqlite.run(
    `INSERT INTO agent_personas VALUES ('p_boss', ?, 'boss', ?, 'claude', 1, 1)`,
    [ME, MAC],
  );
  w.sqlite.run(`INSERT INTO persona_rooms VALUES ('p_boss', ?, 1)`, [ROOM]);
  w.sqlite.run(ROOM_AGENTS_BACKFILL[1]);
  // The seat with no process: a hand-opened Claude does not take it.
  expect(await claimSeat(w.db, claim({ name: "boss", agent: "s_hand" }))).toEqual({ name: "boss-2", won: false });
  // Two processes of the agent at once: one holds `boss`.
  const two = await Promise.all([
    claimSeat(w.db, claim({ name: "boss", agent: "s_p1", persona: "p_boss" })),
    claimSeat(w.db, claim({ name: "boss", agent: "s_p2", persona: "p_boss" })),
  ]);
  expect(two.filter((r) => r.won)).toHaveLength(1);
  expect(w.seats().filter((r) => r.name === "boss")[0].persona_id).toBe("p_boss");
});

test("the backfill makes the seats of today's names and switches, and runs again with no change", async () => {
  const w = world();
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
  // The backfilled seat is found by its agent id when that agent calls with its session (a new CLI).
  expect(await claimSeat(w.db, claim({ agent: "s_a", session: "sess-a" }))).toEqual({ name: "claude", won: true });
  expect(w.seats().find((r) => r.name === "claude")).toMatchObject({ agent_id: "s_a", session_id: "sess-a", epoch: 0 });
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
