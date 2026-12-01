// "Seus agents" (web/features/agents/AgentFoot.svelte) after room_agents became the only source of truth (#693): an
// agent (src/personas.ts) with two seats in a room (two processes: bugmac and bugmac-2) is still one agent in
// GET /api/books/:id/agents. The join on room_agents gave it twice, the footer's keyed list threw
// (each_key_duplicate) and the footer did not render in that room. D1 is a bun:sqlite stand-in.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { Hono } from "hono";
import { uploadsApi as api, type ApiCtx, type ApiServices } from "../src/api";
import { ROOM_AGENTS_SCHEMA } from "../src/roomAgents";
import { AgentsResult } from "../shared/schemas";
import { callableRows } from "../shared/callable";

const ME = "me@test.local",
  ROOM = "roomaaaaaaaa",
  MAC = `m_${"a".repeat(32)}`,
  NOW = Date.now();

function world() {
  const sqlite = new Database(":memory:");
  for (const q of [
    `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, model TEXT, role TEXT, machine_id TEXT, persona_id TEXT, repo TEXT, listening_at INTEGER, listen_room TEXT, seen_at INTEGER, ctx_tokens INTEGER, ctx_window INTEGER, ctx_at INTEGER, ctx_limits TEXT)`,
    `CREATE TABLE agent_reads (agent TEXT, book_id TEXT, seen_at INTEGER)`,
    `CREATE TABLE members (book_id TEXT, email TEXT, claude_on INTEGER, archived_at INTEGER)`,
    `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT)`,
    `CREATE TABLE machines (id TEXT PRIMARY KEY, email TEXT, name TEXT, kind TEXT, kinds TEXT, seen_at INTEGER, created_at INTEGER)`,
    `CREATE TABLE sandboxes (id TEXT PRIMARY KEY, email TEXT, book_id TEXT, name TEXT, state TEXT, run_s INTEGER, rate REAL, disk_rate REAL, checked_at INTEGER, created_at INTEGER)`,
    `CREATE TABLE agent_personas (id TEXT PRIMARY KEY, email TEXT, name TEXT, machine_id TEXT, kind TEXT, main INTEGER, created_at INTEGER)`,
    ...ROOM_AGENTS_SCHEMA,
  ])
    sqlite.run(q);
  sqlite.run(`INSERT INTO books VALUES (?, 'Room')`, [ROOM]);
  sqlite.run(`INSERT INTO members (book_id, email) VALUES (?, ?)`, [ROOM, ME]);
  sqlite.run(`INSERT INTO machines VALUES (?, ?, 'mac', 'herdr', NULL, ?, 1)`, [
    MAC,
    ME,
    NOW,
  ]);
  sqlite.run(
    `INSERT INTO agent_personas VALUES ('p1', ?, 'bugmac', ?, 'claude', 1, 1)`,
    [ME, MAC],
  );
  // Two processes of the agent bugmac, each with its seat (its @name) in the room, both listening.
  for (const [agent, seat, name] of [
    ["s_1", "ra1", "bugmac"],
    ["s_2", "ra2", "bugmac-2"],
  ] as const) {
    sqlite.run(
      `INSERT INTO agents (id, email, client, machine_id, persona_id, listening_at, listen_room, seen_at) VALUES (?, ?, 'claude-code', ?, 'p1', ?, ?, ?)`,
      [agent, ME, MAC, NOW, ROOM, NOW],
    );
    sqlite.run(
      `INSERT INTO room_agents (id, email, book_id, machine_id, agent_id, name, kind, persona_id, on_, lease_at) VALUES (?, ?, ?, ?, ?, ?, 'claude', 'p1', 1, ?)`,
      [seat, ME, ROOM, MAC, agent, name, NOW],
    );
  }
  const svc = {
    listenFresh: 12 * 60_000,
    sqlAll: async (sql: string, ...values: unknown[]) =>
      sqlite.query(sql).all(...(values as never[])),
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

test("an agent with two seats in the room is one agent in the room's agents (no duplicate id for the footer)", async () => {
  const { app } = world();
  const response = await app.request(`/api/books/${ROOM}/agents`);
  expect(response.status).toBe(200);
  const data = AgentsResult.parse(await response.json());
  expect(data.personas?.map((p) => p.id)).toEqual(["p1"]);
  expect(data.personas?.[0]).toMatchObject({
    name: "bugmac",
    on: true,
    listening: true,
  });
  // The footer and its list key their rows by id: one row per agent.
  const ids = callableRows(data, ME).map((row) => `${row.source}:${row.id}`);
  expect(new Set(ids).size).toBe(ids.length);
});

test("an agent with two seats is on when one seat is on, and named by its seat with its own name", async () => {
  const { sqlite, app } = world();
  sqlite.run(`UPDATE room_agents SET on_ = 0 WHERE id = 'ra1'`);
  const data = AgentsResult.parse(
    await (await app.request(`/api/books/${ROOM}/agents`)).json(),
  );
  expect(data.personas).toHaveLength(1);
  expect(data.personas?.[0]).toMatchObject({ name: "bugmac", on: true });
  sqlite.run(`UPDATE room_agents SET on_ = 0`);
  const off = AgentsResult.parse(
    await (await app.request(`/api/books/${ROOM}/agents`)).json(),
  );
  expect(off.personas?.[0]).toMatchObject({ on: false });
});

test("the callable list has one row per agent even when the server sends an agent twice", () => {
  const persona = {
    id: "p1",
    kind: "claude" as const,
    machine: MAC,
    machine_name: "mac",
    online: true,
    on: true,
    listening: false,
  };
  const rows = callableRows(
    {
      claude_on: true,
      sandboxes: [],
      agents: [],
      personas: [
        { ...persona, name: "bugmac" },
        { ...persona, name: "bugmac-2" },
      ],
    },
    ME,
  );
  expect(rows.map((row) => row.name)).toEqual(["bugmac"]);
});
