// "Seus agents" (web/features/agents/AgentFoot.svelte): an agent (src/agentEntity.ts) has one room row, so it is one
// row in GET /api/books/:id/agents (`mine`, #698: two rows gave it twice and the footer's keyed list threw). "ouvindo"
// comes only from the live session of that agent, never from another process of the person (owner, Dec 2026). Every
// agent is listed, the runner's (managed) and the ones a session opened by hand. D1 is a bun:sqlite stand-in.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { Hono } from "hono";
import { uploadsApi as api, type ApiCtx, type ApiServices } from "../src/api";
import { AGENT_LISTEN_SCHEMA } from "../src/agentEntity";
import { ROOM_AGENTS_SCHEMA } from "../src/roomAgents";
import { entityColumns, toEntities } from "./agentEntityFixture";
import { AgentsResult } from "../shared/schemas";
import { callableRows } from "../shared/callable";
import { settleSwitches } from "../src/switchSettle";

const ME = "me@test.local",
  ROOM = "roomaaaaaaaa",
  MAC = `m_${"a".repeat(32)}`,
  NOW = Date.now(),
  AGENT = "a_00000000000040008000000000000001";

function world() {
  const sqlite = new Database(":memory:");
  for (const q of [
    `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, model TEXT, role TEXT, machine_id TEXT, persona_id TEXT, repo TEXT, listening_at INTEGER, listen_room TEXT, seen_at INTEGER, ctx_tokens INTEGER, ctx_window INTEGER, ctx_at INTEGER, ctx_limits TEXT)`,
    `CREATE TABLE agent_reads (agent TEXT, book_id TEXT, seen_at INTEGER)`,
    `CREATE TABLE members (book_id TEXT, email TEXT, claude_on INTEGER, archived_at INTEGER)`,
    `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT)`,
    `CREATE TABLE machines (id TEXT PRIMARY KEY, email TEXT, name TEXT, kind TEXT, kinds TEXT, seen_at INTEGER, created_at INTEGER, runner_acks INTEGER, runner_v TEXT, usage TEXT)`,
    `CREATE TABLE sandboxes (id TEXT PRIMARY KEY, email TEXT, book_id TEXT, name TEXT, state TEXT, run_s INTEGER, rate REAL, disk_rate REAL, checked_at INTEGER, created_at INTEGER)`,
    // track() (src/track.ts): the settle's agent_off events.
    `CREATE TABLE events (id INTEGER PRIMARY KEY, name TEXT NOT NULL, path TEXT, visitor TEXT, country TEXT, user TEXT, dims TEXT, ts INTEGER NOT NULL)`,
    AGENT_LISTEN_SCHEMA,
    ...ROOM_AGENTS_SCHEMA,
  ])
    sqlite.run(q);
  entityColumns(sqlite);
  sqlite.run(`INSERT INTO books VALUES (?, 'Room')`, [ROOM]);
  sqlite.run(`INSERT INTO members (book_id, email) VALUES (?, ?)`, [ROOM, ME]);
  sqlite.run(`INSERT INTO machines VALUES (?, ?, 'mac', 'herdr', NULL, ?, 1, NULL, '1.10.10', NULL)`, [
    MAC,
    ME,
    NOW,
  ]);
  // Two processes of the agent bugmac, both listening to the room: s_1 runs its seat here, s_2 runs nothing here.
  for (const agent of ["s_1", "s_2"])
    sqlite.run(
      `INSERT INTO agents (id, email, client, machine_id, listening_at, listen_room, seen_at) VALUES (?, ?, 'claude-code', ?, ?, ?, ?)`,
      [agent, ME, MAC, NOW, ROOM, NOW],
    );
  sqlite.run(
    `INSERT INTO room_agents (id, email, book_id, machine_id, agent_id, name, kind, on_) VALUES ('00000000-0000-4000-8000-000000000001', ?, ?, ?, 's_1', 'bugmac', 'claude', 1)`,
    [ME, ROOM, MAC],
  );
  toEntities(sqlite);
  sqlite.run(`UPDATE agents SET managed = 1 WHERE id LIKE 'a_%'`);
  const db = {
    prepare: (sql: string) => {
      let args: unknown[] = [];
      const st = {
        bind: (...values: unknown[]) => ((args = values), st),
        all: async () => ({ results: sqlite.query(sql).all(...(args as never[])) }),
        run: async () => ({ meta: { changes: sqlite.query(sql).run(...(args as never[])).changes } }),
      };
      return st;
    },
  };
  const svc = {
    listenFresh: 12 * 60_000,
    sqlAll: async (sql: string, ...values: unknown[]) =>
      sqlite.query(sql).all(...(values as never[])),
    seats: {
      settle: (book: string, downSince: (machine: string) => number | null) =>
        settleSwitches(db, { email: ME, book }, Date.now(), { downSince }),
    },
  } as unknown as ApiServices;
  const app = new Hono<ApiCtx>()
    .use("*", async (c, next) => {
      c.set("email", ME);
      c.set("svc", svc);
      await next();
    })
    .route("/", api);
  return { sqlite, app };
}

test("an agent is one row in the room's agents, and a second seat of it in the room is refused", async () => {
  const { sqlite, app } = world();
  const response = await app.request(`/api/books/${ROOM}/agents`);
  expect(response.status).toBe(200);
  const data = AgentsResult.parse(await response.json());
  expect(data.mine?.map((p) => p.id)).toEqual([AGENT]);
  expect(data.mine?.[0]).toMatchObject({ name: "bugmac", on: true, listening: true, managed: true, bound: true });
  const ids = callableRows(data, ME).map((row) => `${row.source}:${row.id}`);
  expect(new Set(ids).size).toBe(ids.length);
  expect(() =>
    sqlite.run(`INSERT INTO room_agents (id, email, book_id, agent_id, name) VALUES ('x', ?, ?, ?, 'bugmac-2')`, [ME, ROOM, AGENT]),
  ).toThrow();
});

test("each agent of yours carries its kind's plan usage from its machine's last runner report", async () => {
  const { sqlite, app } = world();
  const none = AgentsResult.parse(await (await app.request(`/api/books/${ROOM}/agents`)).json());
  expect(none.mine?.[0]?.usage).toBeUndefined();
  const claude = { five_hour: { pct: 42, resets_at: 1_800_000_000 }, seven_day: { pct: 7, resets_at: 1_800_500_000 }, at: NOW };
  sqlite.run(`UPDATE machines SET usage = ?`, [JSON.stringify({ claude, codex: { seven_day: { pct: 9, resets_at: 1 }, at: NOW } })]);
  const data = AgentsResult.parse(await (await app.request(`/api/books/${ROOM}/agents`)).json());
  expect(data.mine?.[0]?.usage).toEqual(claude);
  // A broken row is no usage, not an error.
  sqlite.run(`UPDATE machines SET usage = '{x'`);
  const broken = await app.request(`/api/books/${ROOM}/agents`);
  expect(broken.status).toBe(200);
  expect(AgentsResult.parse(await broken.json()).mine?.[0]?.usage).toBeUndefined();
});

test("listening is the seat's own live session: another process of the agent does not make it listen", async () => {
  const { sqlite, app } = world();
  sqlite.run(`UPDATE agents SET listening_at = NULL WHERE id = 's_1'`);
  const data = AgentsResult.parse(await (await app.request(`/api/books/${ROOM}/agents`)).json());
  expect(data.mine?.[0]).toMatchObject({ name: "bugmac", listening: false });
  // Its session listens again, but the agent is down (its machine's socket closed): not listening.
  sqlite.run(`UPDATE agents SET listening_at = ? WHERE id = 's_1'`, [NOW]);
  sqlite.run(`UPDATE agents SET state = 'down' WHERE conn_id = 's_1'`);
  const down = AgentsResult.parse(await (await app.request(`/api/books/${ROOM}/agents`)).json());
  expect(down.mine?.[0]).toMatchObject({ listening: false });
  sqlite.run(`UPDATE room_agents SET on_ = 0`);
  const off = AgentsResult.parse(await (await app.request(`/api/books/${ROOM}/agents`)).json());
  expect(off.mine?.[0]).toMatchObject({ on: false });
});

test("an active room heartbeat stays room-specific after another room stops", async () => {
  const { sqlite, app } = world();
  sqlite.run(`UPDATE agents SET listen_room = NULL, listening_at = NULL WHERE id = 's_1'`);
  sqlite.run(`INSERT INTO agent_listeners (agent, book_id, listening_at) VALUES ('s_1', ?, ?)` , [ROOM, NOW]);
  const data = AgentsResult.parse(await (await app.request(`/api/books/${ROOM}/agents`)).json());
  expect(data.agents.find((agent) => agent.id === "s_1")).toMatchObject({
    listening: true,
    all_rooms: false,
    room: "Room",
  });
});

test("the callable list has one row per agent even when the server sends an agent twice", () => {
  const row = {
    id: AGENT,
    kind: "claude" as const,
    machine: MAC,
    machine_name: "mac",
    managed: true,
    online: true,
    on: true,
    listening: false,
  };
  const rows = callableRows(
    {
      claude_on: true,
      sandboxes: [],
      agents: [],
      mine: [
        { ...row, name: "bugmac" },
        { ...row, name: "bugmac-2" },
      ],
    },
    ME,
  );
  expect(rows.map((row) => row.name)).toEqual(["bugmac"]);
});

test("a managed agent whose Claude ran and ended cleanly on an online machine is relaunched (stays on), not shown off", async () => {
  const { sqlite, app } = world();
  sqlite.run(`UPDATE agents SET listening_at = NULL WHERE id = 's_1'`);
  sqlite.run(`UPDATE agents SET state = 'ended' WHERE conn_id = 's_1'`);
  const data = AgentsResult.parse(await (await app.request(`/api/books/${ROOM}/agents`)).json());
  // It stays on and relaunches (codex resume); its switch is not off, so no off_reason (src/switchSettle.ts).
  expect(data.mine?.[0]).toMatchObject({ name: "bugmac", on: true, listening: false });
  expect(data.mine?.[0]?.off_reason).toBeUndefined();
});

test("the list never shows on and not listening: an agent whose Claude exited while its machine is offline is off, with the reason", async () => {
  const { sqlite, app } = world();
  sqlite.run(`UPDATE agents SET listening_at = NULL WHERE id = 's_1'`);
  sqlite.run(`UPDATE agents SET state = 'ended' WHERE conn_id = 's_1'`);
  // The machine is offline: a relaunch there would never land, so the switch goes off with the reason.
  sqlite.run(`UPDATE machines SET seen_at = NULL`);
  const data = AgentsResult.parse(await (await app.request(`/api/books/${ROOM}/agents`)).json());
  expect(data.mine?.[0]).toMatchObject({ name: "bugmac", on: false, listening: false, off_reason: "ended" });
  expect(data.claude_on).toBe(false);
});
