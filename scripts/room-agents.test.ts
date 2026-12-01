// Room agents (src/roomAgents.ts, msg 7268): selfIn gives each agent its seat's name (PR 2) with the atomic claim,
// the backfill makes the seats of today's names and switches, x-deco-chat-session is kept only for its own agent, and
// a seat (DECO_CHAT_SEAT) or --take moves a seat to a new session. D1 is a bun:sqlite stand-in; a batch is one
// transaction, as in D1.
import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { expect, mock, test } from "bun:test";
import {
  claimSeat,
  evictedIn,
  ROOM_AGENTS_BACKFILL,
  ROOM_AGENTS_ONE_PER_PERSONA,
  ROOM_AGENTS_SCHEMA,
  SEAT_LEASE,
  type SeatClaim,
  runnerSeats,
  seatOf,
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
    `CREATE TABLE router_log (book_id TEXT, msg_id INTEGER, email TEXT, decision TEXT, to_ids TEXT, PRIMARY KEY (book_id, msg_id, email))`,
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
  // The name is the seat (PR 2): one is claude, the other claude-2. agent_rooms no longer mirrors it (PR 5).
  const [a, b] = await Promise.all([
    selfIn(w.db, { agent: "s_race1", email: ME, client: "claude-code", session: "sess-race-1" }, ROOM),
    selfIn(w.db, { agent: "s_race2", email: ME, client: "claude-code", session: "sess-race-2" }, ROOM),
  ]);
  expect([a.name, b.name].sort()).toEqual(["claude", "claude-2"]);
  expect(w.sqlite.query(`SELECT name FROM agent_rooms`).all()).toEqual([]);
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

// ---- PR 2: the seat is the name, and it survives a new session ----

const P_MAIN = `p_${"1".repeat(32)}`;
/** The machine's main agent, `claude`, on in ROOM (src/personas.ts), and the seat its runner gets (claude_rooms). */
async function runnerWorld() {
  const w = world();
  w.sqlite.run(`INSERT INTO agent_personas VALUES (?, ?, 'claude', ?, 'claude', 1, 1)`, [P_MAIN, ME, MAC]);
  w.sqlite.run(`INSERT INTO persona_rooms VALUES (?, ?, 1)`, [P_MAIN, ROOM]);
  const seatFor = async () =>
    (await runnerSeats(w.db, ME, MAC, { id: P_MAIN, name: "claude", kind: "claude" }, [{ id: ROOM, on: true }])).get(ROOM)!;
  return { ...w, seatFor };
}
const session = (agent: string, sid: string, seat: string | null = null) => ({
  agent,
  email: ME,
  client: "claude-code",
  session: sid,
  seat: seatOf(seat),
});

test("the runner's seat: made once per room, with a nonce, and its last session", async () => {
  const w = await runnerWorld();
  const first = await w.seatFor();
  expect(first.name).toBe("claude");
  expect(first.session).toBeNull();
  expect(seatOf(first.seat)).not.toBeNull();
  expect(await w.seatFor()).toEqual(first);
  expect(w.seats()).toHaveLength(1);
});

test("rebind after /clear: a new session with the same seat keeps the name, and the old one is evicted", async () => {
  const w = await runnerWorld();
  const { seat } = await w.seatFor();
  w.agent("s_before", "claude-code", null);
  w.agent("s_after", "claude-code", null);
  const before = await selfIn(w.db, session("s_before", "sess-before", seat), ROOM);
  expect(before).toMatchObject({ name: "claude" });
  // The seat tied the process to the machine's agent (persona and machine), with no runner report.
  expect(w.sqlite.query(`SELECT persona_id, machine_id FROM agents WHERE id = 's_before'`).get()).toEqual({ persona_id: P_MAIN, machine_id: MAC });
  // /clear: same process (same DECO_CHAT_SEAT), new session id, new agent id.
  const after = await selfIn(w.db, session("s_after", "sess-after", seat), ROOM);
  expect(after.name).toBe("claude");
  expect(after.evicted).toBeUndefined();
  expect(w.seats()).toEqual([{ name: "claude", agent_id: "s_after", session_id: "sess-after", persona_id: P_MAIN, on_: 1, epoch: 2 }]);
  // The old session: evicted, its listen ends, and it does not get claude-2.
  expect(await evictedIn(w.db, { agent: "s_before", email: ME }, ROOM)).toBe("claude");
  const old = await selfIn(w.db, session("s_before", "sess-before", seat), ROOM);
  expect(old).toMatchObject({ name: "claude", evicted: true });
  expect(w.seats()).toHaveLength(1);
  // A wrong nonce binds nothing: a new name instead.
  w.agent("s_forged", "claude-code", null);
  const forged = await selfIn(w.db, session("s_forged", "sess-forged", seat.replace(/:.*/, `:${"0".repeat(32)}`)), ROOM);
  expect(forged.name).toBe("claude-2");
});

test("fish in the foreground: the runner resumes the seat's session from the server, no pid lookup", async () => {
  // The runner opened a Claude with DECO_CHAT_SEAT and --session-id; the person ran /clear twice. The runner never read
  // ~/.claude/sessions/<pid>.json: the seat says which session to resume.
  const w = await runnerWorld();
  const { seat } = await w.seatFor();
  for (const [agent, sid] of [["s_f1", "sess-fish-1"], ["s_f2", "sess-fish-2"], ["s_f3", "sess-fish-3"]]) {
    w.agent(agent, "claude-code", null);
    expect((await selfIn(w.db, session(agent, sid, seat), ROOM)).name).toBe("claude");
  }
  expect(await w.seatFor()).toMatchObject({ seat, session: "sess-fish-3", name: "claude" });
});

test("--take @name: the taker gets the name, the holder is evicted", async () => {
  const w = world();
  w.agent("s_holder");
  w.agent("s_taker");
  expect((await selfIn(w.db, session("s_holder", "sess-holder"), ROOM)).name).toBe("claude");
  expect((await selfIn(w.db, session("s_taker", "sess-taker"), ROOM)).name).toBe("claude-2");
  const took = await selfIn(w.db, session("s_taker", "sess-taker"), ROOM, Date.now(), { take: "claude" });
  expect(took).toMatchObject({ name: "claude", others: [] });
  expect(w.seats()).toEqual([{ name: "claude", agent_id: "s_taker", session_id: "sess-taker", persona_id: null, on_: 0, epoch: 1 }]);
  expect(await evictedIn(w.db, { agent: "s_holder", email: ME }, ROOM)).toBe("claude");
  expect(await selfIn(w.db, session("s_holder", "sess-holder"), ROOM)).toMatchObject({ name: "claude", evicted: true });
  // The room lists one @claude: the seat.
  expect(w.sqlite.query(`SELECT agent_id, name FROM room_agents WHERE book_id = ?`).all(ROOM)).toEqual([{ agent_id: "s_taker", name: "claude" }]);
  // Calls of the taker later keep it.
  expect((await selfIn(w.db, session("s_taker", "sess-taker"), ROOM)).name).toBe("claude");
});

test("two terminals: claude and claude-2, stable for days, and a hand-opened Claude never takes an agent's name", async () => {
  const w = world();
  w.agent("s_t1");
  w.agent("s_t2");
  const t0 = Date.now();
  for (let day = 0; day < 3; day++) {
    const at = t0 + day * 86400_000;
    // Each one keeps calling (its lease is renewed by its calls), in either order.
    const names = day % 2
      ? [(await selfIn(w.db, session("s_t2", "sess-t2"), ROOM, at)).name, (await selfIn(w.db, session("s_t1", "sess-t1"), ROOM, at)).name].reverse()
      : [(await selfIn(w.db, session("s_t1", "sess-t1"), ROOM, at)).name, (await selfIn(w.db, session("s_t2", "sess-t2"), ROOM, at)).name];
    expect(names).toEqual(["claude", "claude-2"]);
    w.sqlite.run(`UPDATE agents SET seen_at = ?`, [at]);
    w.sqlite.run(`UPDATE room_agents SET lease_at = ?`, [at]);
  }
  expect(w.seats().map((r) => [r.name, r.agent_id])).toEqual([["claude", "s_t1"], ["claude-2", "s_t2"]]);
  // In ROOM_B, where the person has an agent named claude, a hand-opened Claude is claude-2.
  w.sqlite.run(`INSERT INTO agent_personas VALUES (?, ?, 'claude', ?, 'claude', 1, 1)`, [P_MAIN, ME, MAC]);
  expect((await selfIn(w.db, session("s_t1", "sess-t1"), ROOM_B)).name).toBe("claude-2");
});

test("two processes of one agent in a room: one seat, the second gets no row; a stale seat moves", async () => {
  const w = world();
  w.sqlite.run(ROOM_AGENTS_ONE_PER_PERSONA.at(-1)!);
  w.sqlite.run(`INSERT INTO agent_personas VALUES ('p_bug', ?, 'bugmac', ?, 'claude', 0, 1)`, [ME, MAC]);
  w.agent("s_p1", "claude-code", MAC, "p_bug");
  w.agent("s_p2", "claude-code", MAC, "p_bug");
  const t0 = Date.now();
  expect((await selfIn(w.db, { agent: "s_p1", email: ME, client: "claude-code" }, ROOM, t0)).name).toBe("bugmac");
  // Before: the second process got bugmac-2 with the same persona_id. Now: the agent's name, and no second row.
  expect((await selfIn(w.db, { agent: "s_p2", email: ME, client: "claude-code" }, ROOM, t0 + 1000)).name).toBe("bugmac");
  expect(await claimSeat(w.db, claim({ name: "bugmac", agent: "s_p2", persona: "p_bug" }), t0 + 2000)).toEqual({ name: "bugmac", won: false });
  expect(w.seats().map((r) => [r.name, r.agent_id])).toEqual([["bugmac", "s_p1"]]);
  // The first process goes quiet: the second takes the one seat (epoch + 1), and the first is evicted.
  const later = t0 + SEAT_LEASE + 5000;
  expect((await selfIn(w.db, { agent: "s_p2", email: ME, client: "claude-code" }, ROOM, later)).name).toBe("bugmac");
  expect(w.seats().map((r) => [r.name, r.agent_id, r.epoch])).toEqual([["bugmac", "s_p2", 1]]);
  expect(await evictedIn(w.db, { agent: "s_p1", email: ME }, ROOM)).toBe("bugmac");
  // The unique index: a second row of the agent in the room cannot be made.
  expect(() =>
    w.sqlite.run(`INSERT INTO room_agents (id, email, book_id, name, persona_id) VALUES ('x', ?, ?, 'bugmac-2', 'p_bug')`, [ME, ROOM]),
  ).toThrow();
});

test("the merge keeps the freshest seat of an agent, its switch on, repoints router_log, and runs again with no change", () => {
  const w = world();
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
