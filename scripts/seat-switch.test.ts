// A switch that turns seats on (src/seatSwitch.ts flip) checks only the agents of the seats it turns on, by the agents
// primary key. With `agent_id IN (SELECT id FROM agents WHERE …)` it read every agents row on each run: in production
// ~12.6k rows per run, 1.76M rows read in one minute. The seats that it turns on must not change.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { AGENT_ENTITY_ALTERS, AGENTS_CONN_INDEX } from "../src/agentEntity";
import { ROOM_AGENTS_SCHEMA } from "../src/roomAgents";
import { seatSwitch, type SeatDb } from "../src/seatSwitch";

// The tables that the switches read, as src/index.ts makes them. No ANALYZE: like D1, the planner has no statistics.
const SCHEMA = [
  `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, model TEXT, created_at INTEGER, seen_at INTEGER, machine_id TEXT)`,
  `CREATE INDEX agents_email ON agents (email)`,
  ...AGENT_ENTITY_ALTERS,
  AGENTS_CONN_INDEX,
  ...ROOM_AGENTS_SCHEMA,
];

// The seats of a@x.com in room R on machine M. `on`: a switch may turn it on (src/seatSwitch.ts CAN_TURN_ON, on the
// agents row). In some cases the room row's kind and the agent's kind differ: only the agent's kind counts for `on`.
const CASES = [
  {
    name: "managed",
    kind: "claude",
    agent: { managed: 1, state: "idle", conn: false },
    on: true,
  },
  {
    name: "live",
    kind: "claude",
    agent: { state: "live", conn: true },
    on: true,
  },
  { name: "sandbox", kind: "claude", agent: { kind: "sandbox" }, on: true },
  {
    name: "down",
    kind: "claude",
    agent: { state: "down", conn: true },
    on: false,
  },
  {
    name: "liveNoConn",
    kind: "claude",
    agent: { state: "live", conn: false },
    on: false,
  },
  {
    name: "managed0",
    kind: "claude",
    agent: { managed: 0, state: "ended", conn: true },
    on: false,
  },
  {
    name: "roomSandbox",
    kind: "sandbox",
    agent: { kind: "claude" },
    on: false,
  },
  // A sandbox's seat: "Ligar Claude" (mine) skips it, `every` and its machine turn it on.
  {
    name: "sandboxSeat",
    kind: "sandbox",
    agent: { kind: "sandbox" },
    on: true,
  },
] as const;

function seeded() {
  const db = new Database(":memory:");
  for (const q of SCHEMA) db.run(q);
  const agent = db.query(
    `INSERT INTO agents (id, email, machine_id, kind, managed, state, conn_id) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const seat = db.query(
    `INSERT INTO room_agents (id, email, book_id, machine_id, agent_id, name, kind, on_, removed_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
  );
  for (const c of CASES) {
    const a = c.agent as {
      kind?: string;
      managed?: number;
      state?: string;
      conn?: boolean;
    };
    agent.run(
      `a_${c.name}`,
      "a@x.com",
      "M",
      a.kind ?? "claude",
      a.managed ?? null,
      a.state ?? null,
      a.conn ? `s_${c.name}` : null,
    );
    seat.run(
      `ra_${c.name}`,
      "a@x.com",
      "R",
      "M",
      `a_${c.name}`,
      c.name,
      c.kind,
      null,
    );
  }
  // A removed seat, another person's seat and another room's seat, all of agents that can turn on: they stay off.
  agent.run("a_removed", "a@x.com", "M", "claude", 1, null, null);
  seat.run(
    "ra_removed",
    "a@x.com",
    "R",
    "M",
    "a_removed",
    "removed",
    "claude",
    1,
  );
  agent.run("a_other", "b@x.com", "M", "claude", 1, null, null);
  seat.run("ra_other", "b@x.com", "R", "M", "a_other", "other", "claude", null);
  agent.run("a_room", "a@x.com", "M", "claude", 1, null, null);
  seat.run("ra_room", "a@x.com", "S", "M", "a_room", "room", "claude", null);
  // Many more agents rows (sessions), so a scan of agents shows.
  for (let i = 0; i < 500; i++)
    agent.run(`s_${i}`, "c@x.com", null, null, null, null, null);
  return db;
}

/** A D1 shim that runs on bun:sqlite and keeps each statement with its binds. */
function d1(db: Database, seen: { sql: string; args: unknown[] }[]): SeatDb {
  const stmt = (sql: string, args: unknown[] = []) => {
    const q = () => {
      seen.push({ sql, args });
      return db.query(sql);
    };
    const s = {
      bind: (...a: unknown[]) => stmt(sql, a),
      first: async <T>() =>
        (q().get(...(args as string[])) ?? null) as T | null,
      all: async <T>() => ({ results: q().all(...(args as string[])) as T[] }),
      run: async () => ({
        meta: { changes: q().run(...(args as string[])).changes },
      }),
    };
    return s;
  };
  return { prepare: (sql: string) => stmt(sql) };
}

const plan = (db: Database, s: { sql: string; args: unknown[] }) =>
  db
    .query<{ detail: string }, string[]>(`EXPLAIN QUERY PLAN ${s.sql}`)
    .all(...(s.args as string[]))
    .map((r) => r.detail);

const onNow = (db: Database) =>
  db
    .query<{ id: string }, []>(
      `SELECT id FROM room_agents WHERE on_ = 1 ORDER BY id`,
    )
    .all()
    .map((r) => r.id);

describe("seatSwitch on", () => {
  const runs: [string, (db: SeatDb) => Promise<unknown>, string[]][] = [
    [
      "mine",
      (db) => seatSwitch.mine(db, "a@x.com", "R", true),
      CASES.filter((c) => c.on && c.kind !== "sandbox").map(
        (c) => `ra_${c.name}`,
      ),
    ],
    [
      "mine, every",
      (db) => seatSwitch.mine(db, "a@x.com", "R", true, true),
      CASES.filter((c) => c.on).map((c) => `ra_${c.name}`),
    ],
    [
      "machine",
      (db) => seatSwitch.machine(db, "a@x.com", "M", "R", true),
      CASES.filter((c) => c.on).map((c) => `ra_${c.name}`),
    ],
    [
      "row",
      (db) => seatSwitch.row(db, "a@x.com", "a_live", "R", true),
      ["ra_live"],
    ],
  ];
  for (const [name, run, want] of runs)
    test(`${name}: reads agents by its primary key, and turns on the same seats`, async () => {
      const db = seeded();
      const seen: { sql: string; args: unknown[] }[] = [];
      await run(d1(db, seen));
      const flips = seen.filter((s) =>
        /FROM room_agents|UPDATE room_agents/.test(s.sql),
      );
      expect(flips.length).toBeGreaterThan(0);
      for (const s of flips)
        expect(plan(db, s).filter((d) => /SCAN agents/.test(d))).toEqual([]);
      expect(onNow(db)).toEqual([...want].sort());
    });

  test("row: a session opened by hand that is down is not turned on", async () => {
    const db = seeded();
    expect(
      await seatSwitch.row(d1(db, []), "a@x.com", "a_down", "R", true),
    ).toBe("down");
    expect(onNow(db)).toEqual([]);
  });
});
