// `deco-chat listen --take` (take_seat in src/agent.ts) takes an agent by its name (`claude`) or by its full form
// (`ana-claude`, `<handle>-<name>`), which is how people mention it. Before, only the name matched: `--take
// @ana-claude` said "no agent" and the unlinked note did not say which name to use.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import {
  AGENT_ENTITY_ALTERS,
  AGENTS_CONN_INDEX,
  bindAgent,
  noAgentWords,
  personAgents,
  takeName,
  unlinkedWords,
  type AgentDb,
  type Conn,
} from "../src/agentEntity";
import { ROOM_AGENTS_SCHEMA } from "../src/roomAgents";

const SCHEMA = [
  `CREATE TABLE users (email TEXT PRIMARY KEY, handle TEXT)`,
  `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, model TEXT, created_at INTEGER, seen_at INTEGER, machine_id TEXT)`,
  ...AGENT_ENTITY_ALTERS,
  AGENTS_CONN_INDEX,
  ...ROOM_AGENTS_SCHEMA,
];

/** A D1 shim on bun:sqlite. */
function d1(db: Database): AgentDb {
  const stmt = (sql: string, args: unknown[] = []) => {
    const s = {
      bind: (...a: unknown[]) => stmt(sql, a),
      first: async <T>() =>
        (db.query(sql).get(...(args as string[])) ?? null) as T | null,
      all: async <T>() => ({
        results: db.query(sql).all(...(args as string[])) as T[],
      }),
      run: async () => ({
        meta: { changes: db.query(sql).run(...(args as string[])).changes },
      }),
    };
    return s;
  };
  return { prepare: (sql: string) => stmt(sql) };
}

// Room R: ana (handle `ana`) has `claude` and `reviewer`, a removed `old` and a sandbox; bia (no handle: her email's
// local part) has `claude`. Room S: ana has `codex`.
function seeded() {
  const db = new Database(":memory:");
  for (const q of SCHEMA) db.run(q);
  db.run(`INSERT INTO users (email, handle) VALUES ('ana@x.com', 'ana')`);
  const seat = (
    id: string,
    email: string,
    book: string,
    name: string,
    kind = "claude",
    removed: number | null = null,
  ) => {
    db.run(
      `INSERT INTO agents (id, email, machine_id, kind) VALUES (?, ?, 'M', ?)`,
      [id, email, kind],
    );
    db.run(
      `INSERT INTO room_agents (id, email, book_id, machine_id, agent_id, name, kind, on_, removed_at) VALUES (?, ?, ?, 'M', ?, ?, ?, 1, ?)`,
      [`ra_${id}`, email, book, id, name, kind, removed],
    );
  };
  seat("a_claude", "ana@x.com", "R", "claude");
  seat("a_reviewer", "ana@x.com", "R", "reviewer");
  seat("a_old", "ana@x.com", "R", "old", "claude", 1);
  seat("a_sandbox", "ana@x.com", "R", "sandbox-1", "sandbox");
  seat("a_bia", "bia@x.com", "R", "claude");
  seat("a_codex", "ana@x.com", "S", "codex", "codex");
  db.run(
    `INSERT INTO agents (id, email, machine_id) VALUES ('s_1', 'ana@x.com', 'M')`,
  );
  return d1(db);
}

const conn: Conn = {
  email: "ana@x.com",
  conn: "s_1",
  session: null,
  machine: "M",
  folder: null,
  kind: "claude",
  role: null,
  cli: null,
  token: null,
  created: 1,
  on: true,
};

describe("take_seat by name or full form", () => {
  test("personAgents: the person's live agents in the room, no sandbox, with their full form", async () => {
    const db = seeded();
    expect(await personAgents(db, "ana@x.com", "R")).toEqual([
      { name: "claude", full: "ana-claude" },
      { name: "reviewer", full: "ana-reviewer" },
    ]);
    expect(await personAgents(db, "bia@x.com", "R")).toEqual([
      { name: "claude", full: "bia-claude" },
    ]);
    expect(await personAgents(db, "ana@x.com", "T")).toEqual([]);
  });

  test("takeName maps the full form to the name, and not another person's", async () => {
    const mine = await personAgents(seeded(), "ana@x.com", "R");
    expect(takeName("claude", mine)).toBe("claude");
    expect(takeName("ana-claude", mine)).toBe("claude");
    expect(takeName("ana-reviewer", mine)).toBe("reviewer");
    expect(takeName("bia-claude", mine)).toBeNull();
    expect(takeName("old", mine)).toBeNull();
    expect(takeName("ana-old", mine)).toBeNull();
  });

  test("--take @ana-claude binds the agent @claude", async () => {
    const db = seeded();
    const name = takeName(
      "ana-claude",
      await personAgents(db, "ana@x.com", "R"),
    );
    const bound = await bindAgent(db, conn, "R", 10, { take: name! });
    expect(bound?.row.name).toBe("claude");
    expect(bound?.row.id).toBe("a_claude");
    expect(bound?.superseded).toBeUndefined();
  });

  test("the no-agent error lists the person's agents and the command", async () => {
    const mine = await personAgents(seeded(), "ana@x.com", "R");
    expect(noAgentWords("ana-x", mine)).toBe(
      "no agent @ana-x in this room. Your agents here: @claude (@ana-claude), @reviewer (@ana-reviewer). Run: deco-chat listen --take @claude",
    );
    expect(noAgentWords("claude", [])).toBe(
      "no agent @claude in this room: add it in the room's agents list in the app first",
    );
  });

  test("the unlinked words name the agents to take", async () => {
    const mine = await personAgents(seeded(), "ana@x.com", "R");
    const w = unlinkedWords(mine);
    expect(w).toContain(
      "`deco-chat listen --take @claude` or `deco-chat listen --take @reviewer`",
    );
    expect(w).toContain("@claude (@ana-claude), @reviewer (@ana-reviewer)");
    const none = unlinkedWords([]);
    expect(none).toContain("add an agent in the room's agents list in the app");
    expect(none).not.toContain("your agents in this room");
  });
});
