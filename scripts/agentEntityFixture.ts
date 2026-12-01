// Test helpers for the agent entity (src/agentEntity.ts): the columns that make an `agents` row an agent, and the
// one-time move (src/roomAgents.ts AGENTS_ENTITY) that turns room_agents rows written in the old shape (agent_id = the
// connection) into agents. Tests that write seats by hand write them as before and call toEntities.
import type { Database } from "bun:sqlite";
import { AGENT_ENTITY_ALTERS } from "../src/agentEntity";
import { AGENTS_ENTITY } from "../src/roomAgents";

/** The agent columns, and the columns of the real table that a test's short `agents` table may lack. */
export function entityColumns(sqlite: Database) {
  for (const q of [...AGENT_ENTITY_ALTERS, `ALTER TABLE agents ADD COLUMN created_at INTEGER`, `ALTER TABLE agents ADD COLUMN model TEXT`])
    try {
      sqlite.run(q);
    } catch {}
}

export function toEntities(sqlite: Database, now = Date.now()) {
  for (const q of AGENTS_ENTITY) sqlite.query(q).run(...((q.includes("?1") ? [now] : []) as never[]));
}
