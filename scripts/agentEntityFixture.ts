// Test helpers for the agent entity (src/agentEntity.ts): the columns that make an `agents` row an agent, and a
// stand-in for the one-time move (removed from src/ once it ran in production) for tests that write a seat by hand with
// agent_id = its connection: each such row gets its agent (`a_` + the row id), live on that connection.
import type { Database } from "bun:sqlite";
import { AGENT_ENTITY_ALTERS } from "../src/agentEntity";
import { ROOM_AGENTS_ALTERS } from "../src/roomAgents";

/** The agent columns, the switch's off reason (room_agents, when the test made it), and the columns of the real table that a test's short `agents` table may lack. */
export function entityColumns(sqlite: Database) {
  for (const q of [...AGENT_ENTITY_ALTERS, ...ROOM_AGENTS_ALTERS, `ALTER TABLE agents ADD COLUMN created_at INTEGER`, `ALTER TABLE agents ADD COLUMN model TEXT`])
    try {
      sqlite.run(q);
    } catch {}
}

const NOT_ENTITY = `agent_id NOT LIKE 'a!_%' ESCAPE '!'`;
export function toEntities(sqlite: Database, now = Date.now()) {
  sqlite.run(
    `INSERT INTO agents (id, email, client, created_at, kind, machine_id, role, persona_id, conn_id, epoch, state, started_at)
     SELECT 'a_' || replace(ra.id, '-', ''), ra.email, coalesce(ra.kind, 'claude'), ?1, coalesce(ra.kind, 'claude'), ra.machine_id, ra.role, ra.persona_id,
       ra.agent_id, 0, 'live', ?1
     FROM room_agents ra WHERE ${NOT_ENTITY} ON CONFLICT(id) DO NOTHING`,
    [now],
  );
  sqlite.run(`UPDATE room_agents SET agent_id = 'a_' || replace(id, '-', '') WHERE ${NOT_ENTITY}`);
}
