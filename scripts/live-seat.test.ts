// Soft delete of room agents (refs plan PR 4a): every reader of room_agents filters the live seats (src/liveSeat.ts
// LIVE_SEAT), so a removed agent's row, which stays from PR 4b on, never reaches routing, the runner or the app's lists.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { removedIn } from "../src/agentEntity";
import { DESIRED_SQL } from "../src/desiredState";
import { ROOM_AGENTS_SCHEMA, seatsOf } from "../src/roomAgents";
import { entityColumns } from "./agentEntityFixture";

/** The statements that may read removed rows, each with why. */
const ALLOWED: { file: string; has: string }[] = [
  // One-time migrations that copy or move every row.
  { file: "roomAgents.ts", has: "INSERT INTO room_agents_v2" },
  { file: "desiredState.ts", has: "UPDATE agents SET managed = 1" },
  // removedIn reads the removed agent's own row for its name (its stop text).
  {
    file: "agentEntity.ts",
    has: "SELECT ra.name FROM room_agents ra WHERE ra.agent_id = e.id",
  },
  // The removing agents' list (api.ts `stopping`) reads a removed agent's name from its own (removed) row.
  {
    file: "api.ts",
    has: "coalesce((SELECT ra.name FROM room_agents ra WHERE ra.agent_id = e.id), e.name) AS name",
  },
  // agentNamesById: a removed agent's messages keep its name (messages.agent_name read through agent_id).
  {
    file: "roomAgents.ts",
    has: "SELECT agent_id, name, removed_at FROM room_agents WHERE book_id = ? AND agent_id IN",
  },
  // refsEvidence: an old row's connection may be a removed agent's (refs backfill).
  {
    file: "roomAgents.ts",
    has: "removed seats included: evidence for old rows",
  },
  // agent_names: every name an agent had, removed seats too (their old tags still link).
  {
    file: "roomAgents.ts",
    has: "removed seats too: every name",
  },
  {
    file: "roomAgents.ts",
    has: "removed seats too: their old tags",
  },
  // flip's `where` is built with LIVE_SEAT a line above.
  {
    file: "seatSwitch.ts",
    has: "const live = `(${where0}) AND ${LIVE_SEAT()}`",
  },
];

test("every FROM|JOIN room_agents in src/ filters LIVE_SEAT", () => {
  const dir = join(import.meta.dir, "../src");
  const bad: string[] = [];
  let seen = 0;
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".ts"))) {
    const text = readFileSync(join(dir, file), "utf8");
    for (const m of text.matchAll(/(FROM|JOIN)\s+room_agents\b/g)) {
      const start = text.lastIndexOf("`", m.index) + 1,
        end = text.indexOf("`", m.index);
      const sql = text.slice(start, end);
      if (
        sql.startsWith("room_agents") ||
        /^\s*\/\/|^\s*\*/.test(
          text.slice(text.lastIndexOf("\n", m.index) + 1, m.index),
        )
      )
        continue; // a comment
      seen++;
      if (/LIVE_SEAT|removed_at IS NULL/.test(sql)) continue;
      if (
        ALLOWED.some(
          (a) =>
            a.file === file &&
            text
              .slice(Math.max(0, m.index - 600), m.index + 300)
              .includes(a.has),
        )
      )
        continue;
      bad.push(`${file}: ${sql.replace(/\s+/g, " ").slice(0, 140)}`);
    }
  }
  expect(seen).toBeGreaterThan(25);
  expect(bad).toEqual([]);
});

const ME = "me@x",
  ROOM = "roomaaaaaaaa",
  MAC = `m_${"a".repeat(32)}`;
function world() {
  const db = new Database(":memory:");
  for (const q of [
    `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, role TEXT, machine_id TEXT, persona_id TEXT, listening_at INTEGER, listen_room TEXT, seen_at INTEGER, created_at INTEGER)`,
    `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT)`,
    `CREATE TABLE members (book_id TEXT, email TEXT, archived_at INTEGER)`,
    `CREATE TABLE machines (id TEXT PRIMARY KEY, email TEXT, seen_at INTEGER)`,
    ...ROOM_AGENTS_SCHEMA,
  ])
    db.run(q);
  entityColumns(db);
  db.run(`INSERT INTO books VALUES (?, 'A')`, [ROOM]);
  db.run(`INSERT INTO members VALUES (?, ?, NULL)`, [ROOM, ME]);
  const add = (id: string, name: string, removed: number | null) => {
    db.run(
      `INSERT INTO agents (id, email, client, kind, machine_id, managed, nonce, state, conn_id, book_id, name) VALUES (?, ?, 'claude', 'claude', ?, 1, 'n', ?, ?, ?, ?)`,
      [id, ME, MAC, removed ? "removed" : "idle", `c_${id}`, ROOM, name],
    );
    db.run(
      `INSERT INTO room_agents (id, email, book_id, machine_id, agent_id, name, kind, on_, removed_at) VALUES (?, ?, ?, ?, ?, ?, 'claude', 1, ?)`,
      [`r_${id}`, ME, ROOM, MAC, id, name, removed],
    );
  };
  const d1 = {
    prepare: (sql: string) => {
      let args: unknown[] = [];
      const st = {
        bind: (...a: unknown[]) => ((args = a), st),
        first: async () => db.query(sql).get(...(args as never[])) ?? null,
        all: async () => ({ results: db.query(sql).all(...(args as never[])) }),
      };
      return st;
    },
  };
  return { db, d1, add };
}

test("a removed row: hidden from the seats and the desired list, its name free again, its session told its name", async () => {
  const w = world();
  w.add("a_old", "claude", 1);
  // The partial unique index: a live agent may take the removed one's name.
  w.add("a_new", "claude", null);
  expect(() => w.add("a_dup", "claude", null)).toThrow();
  expect((await seatsOf(w.d1 as never, ME, ROOM)).map((s) => s.id)).toEqual([
    "r_a_new",
  ]);
  const desired = w.db.query(DESIRED_SQL).all(ME, MAC, 0) as {
    agent_id: string;
  }[];
  expect(desired.map((r) => r.agent_id)).toEqual(["a_new"]);
  // The removed agent's session still reads its name from its (removed) row.
  w.db.run(`UPDATE agents SET name = NULL WHERE id = 'a_old'`);
  expect(
    await removedIn(w.d1 as never, { agent: "c_a_old", email: ME }, ROOM),
  ).toBe("claude");
});
