// "Seus agents" (web/features/agents/AgentFoot.svelte): an agent (src/personas.ts) has one seat per room
// (room_agents_persona), so it is one row in GET /api/books/:id/agents (#698: two seats gave it twice and the footer's
// keyed list threw). "ouvindo" comes only from the live session of that seat's agent (src/agentEntity.ts), never from
// another process of the person (owner, Dec 2026). D1 is a bun:sqlite stand-in.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { Hono } from "hono";
import { uploadsApi as api, type ApiCtx, type ApiServices } from "../src/api";
import { ROOM_AGENTS_PERSONA_INDEX, ROOM_AGENTS_SCHEMA } from "../src/roomAgents";
import { entityColumns, toEntities } from "./agentEntityFixture";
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
    `CREATE TABLE machines (id TEXT PRIMARY KEY, email TEXT, name TEXT, kind TEXT, kinds TEXT, seen_at INTEGER, created_at INTEGER, runner_acks INTEGER)`,
    `CREATE TABLE sandboxes (id TEXT PRIMARY KEY, email TEXT, book_id TEXT, name TEXT, state TEXT, run_s INTEGER, rate REAL, disk_rate REAL, checked_at INTEGER, created_at INTEGER)`,
    `CREATE TABLE agent_personas (id TEXT PRIMARY KEY, email TEXT, name TEXT, machine_id TEXT, kind TEXT, main INTEGER, created_at INTEGER)`,
    ...ROOM_AGENTS_SCHEMA,
    ROOM_AGENTS_PERSONA_INDEX,
  ])
    sqlite.run(q);
  entityColumns(sqlite);
  sqlite.run(`INSERT INTO books VALUES (?, 'Room')`, [ROOM]);
  sqlite.run(`INSERT INTO members (book_id, email) VALUES (?, ?)`, [ROOM, ME]);
  sqlite.run(`INSERT INTO machines VALUES (?, ?, 'mac', 'herdr', NULL, ?, 1, NULL)`, [
    MAC,
    ME,
    NOW,
  ]);
  sqlite.run(
    `INSERT INTO agent_personas VALUES ('p1', ?, 'bugmac', ?, 'claude', 1, 1)`,
    [ME, MAC],
  );
  // Two processes of the agent bugmac, both listening to the room: s_1 runs its seat here, s_2 runs nothing here.
  for (const agent of ["s_1", "s_2"])
    sqlite.run(
      `INSERT INTO agents (id, email, client, machine_id, persona_id, listening_at, listen_room, seen_at) VALUES (?, ?, 'claude-code', ?, 'p1', ?, ?, ?)`,
      [agent, ME, MAC, NOW, ROOM, NOW],
    );
  sqlite.run(
    `INSERT INTO room_agents (id, email, book_id, machine_id, agent_id, name, kind, persona_id, on_) VALUES ('00000000-0000-4000-8000-000000000001', ?, ?, ?, 's_1', 'bugmac', 'claude', 'p1', 1)`,
    [ME, ROOM, MAC],
  );
  toEntities(sqlite);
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

test("an agent is one row in the room's agents, and a second seat of it in the room is refused", async () => {
  const { sqlite, app } = world();
  const response = await app.request(`/api/books/${ROOM}/agents`);
  expect(response.status).toBe(200);
  const data = AgentsResult.parse(await response.json());
  expect(data.personas?.map((p) => p.id)).toEqual(["p1"]);
  expect(data.personas?.[0]).toMatchObject({ name: "bugmac", on: true, listening: true });
  const ids = callableRows(data, ME).map((row) => `${row.source}:${row.id}`);
  expect(new Set(ids).size).toBe(ids.length);
  expect(() =>
    sqlite.run(`INSERT INTO room_agents (id, email, book_id, agent_id, name, persona_id) VALUES ('x', ?, ?, 'a_x', 'bugmac-2', 'p1')`, [ME, ROOM]),
  ).toThrow();
});

test("listening is the seat's own live session: another process of the agent does not make it listen", async () => {
  const { sqlite, app } = world();
  sqlite.run(`UPDATE agents SET listening_at = NULL WHERE id = 's_1'`);
  const data = AgentsResult.parse(await (await app.request(`/api/books/${ROOM}/agents`)).json());
  expect(data.personas?.[0]).toMatchObject({ name: "bugmac", listening: false });
  // Its session listens again, but the agent is down (its machine's socket closed): not listening.
  sqlite.run(`UPDATE agents SET listening_at = ? WHERE id = 's_1'`, [NOW]);
  sqlite.run(`UPDATE agents SET state = 'down' WHERE conn_id = 's_1'`);
  const down = AgentsResult.parse(await (await app.request(`/api/books/${ROOM}/agents`)).json());
  expect(down.personas?.[0]).toMatchObject({ listening: false });
  sqlite.run(`UPDATE room_agents SET on_ = 0`);
  const off = AgentsResult.parse(await (await app.request(`/api/books/${ROOM}/agents`)).json());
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
