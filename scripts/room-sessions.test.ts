// ROOM_SESSIONS_SQL (src/roomAgents.ts, GET /api/books/:id/agents) reads only the sessions that can pass its WHERE: the
// fresh listeners and the recent readers, each from its index. Before, it read every session of every member of the
// room (members → agents_email): ~11k rows per call in the largest rooms in production.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { AGENT_ENTITY_ALTERS, AGENTS_CONN_INDEX } from "../src/agentEntity";
import {
  ROOM_AGENTS_SCHEMA,
  ROOM_SESSION_CANDIDATES,
  ROOM_SESSIONS_INDEXES,
  ROOM_SESSIONS_SQL,
} from "../src/roomAgents";

// The tables that the query reads, as src/index.ts makes them (SCHEMA, ALTERS, POST_ALTERS). No ANALYZE: like D1, the
// planner has no statistics.
const SCHEMA = [
  `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT, updated_at INTEGER, archived_at INTEGER, private INTEGER)`,
  `CREATE TABLE members (book_id TEXT, email TEXT, archived_at INTEGER, PRIMARY KEY (book_id, email))`,
  `CREATE INDEX members_email ON members (email)`,
  `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, model TEXT, created_at INTEGER, seen_at INTEGER,
    listening_at INTEGER, listen_room TEXT, repo TEXT, ctx_tokens INTEGER, ctx_window INTEGER, ctx_at INTEGER,
    ctx_limits TEXT, machine_id TEXT, role TEXT)`,
  `CREATE INDEX agents_email ON agents (email)`,
  ...AGENT_ENTITY_ALTERS,
  AGENTS_CONN_INDEX,
  `CREATE TABLE agent_reads (agent TEXT, book_id TEXT, email TEXT, last_id INTEGER, delivered_id INTEGER,
    seen_at INTEGER, name_seen TEXT, PRIMARY KEY (agent, book_id))`,
  `CREATE INDEX agent_reads_email ON agent_reads (email, book_id)`,
  ...ROOM_AGENTS_SCHEMA,
];

const NOW = 1_800_000_000_000,
  MIN = 60_000,
  DAY = 86_400_000;
// ?1 room, ?2 listening since, ?3 here since (1 h), ?4 you, ?5 yours here since (14 days): as src/api.ts agentsApi.
const ARGS = ["R", NOW - 12 * MIN, NOW - 60 * MIN, "a@x.com", NOW - 14 * DAY];

/** Room R with four people (S has a fifth, not in R). Each person has 120 sessions, most of them old; the rest cover
 *  every branch of the WHERE and its edges: a room listener (fresh, stale), a legacy listener (all rooms, this room,
 *  another room; fresh, stale), a reader here (1 h, 14 days, older), an `n_` session, sessions with a seat. */
function seeded(indexes = true) {
  const db = new Database(":memory:");
  for (const q of SCHEMA) db.run(q);
  if (indexes) for (const q of ROOM_SESSIONS_INDEXES) db.run(q);
  db.run(`INSERT INTO books (id, title) VALUES ('R', 'R'), ('S', 'S')`);
  const people = ["a@x.com", "b@x.com", "c@x.com", "d@x.com"];
  for (const p of people)
    db.run(`INSERT INTO members (book_id, email) VALUES ('R', ?), ('S', ?)`, [
      p,
      p,
    ]);
  db.run(`INSERT INTO members (book_id, email) VALUES ('S', 'e@x.com')`);
  const agent = db.prepare(
    `INSERT INTO agents (id, email, client, seen_at, listening_at, listen_room, machine_id) VALUES (?, ?, 'claude-code', ?, ?, ?, ?)`,
  );
  const listener = db.prepare(
    `INSERT INTO agent_listeners (agent, book_id, listening_at) VALUES (?, ?, ?)`,
  );
  const read = db.prepare(
    `INSERT INTO agent_reads (agent, book_id, email, last_id, seen_at) VALUES (?, ?, ?, 0, ?)`,
  );
  let seat = 0;
  for (const p of [...people, "e@x.com"])
    for (let s = 0; s < 120; s++) {
      const id = `${s === 7 ? "n_" : "s"}${p}${s}`;
      const at = (ago: number) => NOW - ago;
      // Legacy listening: s%10 0 all rooms fresh, 1 all rooms stale, 2 this room fresh, 3 another room fresh.
      const legacy = [
        [at(MIN), null],
        [at(20 * MIN), null],
        [at(2 * MIN), "R"],
        [at(3 * MIN), "S"],
      ][s % 10] as [number, string | null] | undefined;
      agent.run(
        id,
        p,
        s < 100 ? at((200 - s) * DAY) : at(s * MIN),
        legacy?.[0] ?? null,
        legacy?.[1] ?? null,
        `m${p}`,
      );
      // Room listeners: s%9 0 fresh here, 1 stale here, 2 fresh elsewhere.
      if (s % 9 === 0) listener.run(id, "R", at(5 * MIN));
      if (s % 9 === 1) listener.run(id, "R", at(30 * MIN));
      if (s % 9 === 2) listener.run(id, "S", at(5 * MIN));
      // Reads: s%7 0 here 10 min ago, 1 here 3 days ago, 2 here 30 days ago, 3 elsewhere now; older sessions read
      // here long ago.
      if (s % 7 === 0) read.run(id, "R", p, at(10 * MIN));
      else if (s % 7 === 1) read.run(id, "R", p, at(3 * DAY));
      else if (s % 7 === 2) read.run(id, "R", p, at(30 * DAY));
      else if (s % 7 === 3) read.run(id, "S", p, at(MIN));
      else if (s < 100) read.run(id, "R", p, at((300 - s) * DAY));
      if (s % 11 === 0) {
        const e = `e${id}`;
        db.run(
          `INSERT INTO agents (id, email, client, machine_id, conn_id) VALUES (?, ?, 'claude-code', ?, ?)`,
          [e, p, `m${p}`, id],
        );
        db.run(
          `INSERT INTO room_agents (id, email, book_id, machine_id, agent_id, name, kind, on_) VALUES (?, ?, 'R', ?, ?, ?, 'claude', ?)`,
          [`ra${seat}`, p, `m${p}`, e, `c${seat}`, seat++ % 2],
        );
      }
    }
  return db;
}

/** The query without the candidate list: every session of every member, as before. */
const plain = (sql: string) =>
  sql.replace(`${ROOM_SESSION_CANDIDATES} AND `, "");

const plan = (db: Database, sql: string) =>
  db
    .query<{ detail: string }, (string | number)[]>(`EXPLAIN QUERY PLAN ${sql}`)
    .all(...ARGS)
    .map((r) => r.detail);

describe("ROOM_SESSIONS_SQL", () => {
  test("the plain query reads every session of every member", () => {
    expect(ROOM_SESSIONS_SQL).not.toBe(plain(ROOM_SESSIONS_SQL));
    const before = plan(seeded(false), plain(ROOM_SESSIONS_SQL)).join("\n");
    expect(before).toContain("SEARCH ag USING INDEX agents_email (email=?)");
  });

  test("it reads its candidates by index and each session by id", () => {
    const after = plan(seeded(), ROOM_SESSIONS_SQL);
    const text = after.join("\n");
    expect(after[0]).toBe(
      "SEARCH ag USING INDEX sqlite_autoindex_agents_1 (id=?)",
    );
    expect(text).toContain(
      "SEARCH al USING INDEX agent_listeners_book (book_id=? AND listening_at>?)",
    );
    expect(text).toContain(
      "SEARCH la USING INDEX agents_listening (listening_at>?)",
    );
    expect(text).toContain(
      "SEARCH rr USING INDEX agent_reads_book_seen (book_id=? AND seen_at>?)",
    );
    expect(text).not.toContain("agents_email");
    // UNION would let D1's planner merge sorted parts and read every session in id order (SCAN la, production).
    expect(ROOM_SESSION_CANDIDATES).not.toMatch(/\bUNION\b(?! ALL)/);
    expect(text).not.toContain("MERGE");
    expect(text).not.toMatch(/\bSCAN (ag|al|la|rr|m|r)\b/);
  });

  test("it gives the same rows as the plain query", () => {
    const db = seeded();
    const rows = db.query(ROOM_SESSIONS_SQL).all(...ARGS);
    expect(rows).toEqual(db.query(plain(ROOM_SESSIONS_SQL)).all(...ARGS));
    // Every branch has rows: fresh listeners (room and legacy), readers in the last hour, your readers of 14 days.
    expect(rows.length).toBeGreaterThan(30);
    expect(rows.length).toBeLessThanOrEqual(40);
    const ids = rows.map((r) => (r as { id: string }).id);
    expect(ids.some((id) => id.startsWith("n_"))).toBe(false);
    expect(ids.some((id) => id.includes("e@x.com"))).toBe(false);
    // Without the LIMIT too (the seeded room has more than 40 sessions to show).
    const all = (sql: string) =>
      db.query(sql.replace("LIMIT 40", "LIMIT 1000")).all(...ARGS);
    const every = all(ROOM_SESSIONS_SQL);
    expect(every.length).toBeGreaterThan(40);
    expect(every).toEqual(all(plain(ROOM_SESSIONS_SQL)));
  });

  test("a legacy listener of another room is no candidate", () => {
    const db = seeded();
    const candidates = (sql: string) =>
      db
        .query<{ id: string }, (string | number)[]>(
          `SELECT ag.id FROM agents ag WHERE ${sql} ORDER BY ag.id`,
        )
        .all(...ARGS)
        .map((r) => r.id);
    const now = candidates(ROOM_SESSION_CANDIDATES);
    const before = candidates(
      ROOM_SESSION_CANDIDATES.replace(
        " AND (la.listen_room IS NULL OR la.listen_room = ?1)",
        "",
      ),
    );
    expect(now.length).toBeLessThan(before.length);
    // What it leaves out listens (legacy) to another room only: the WHERE drops it anyway.
    const out = before.filter((id) => !now.includes(id));
    for (const id of out)
      expect(
        db.query(`SELECT listen_room FROM agents WHERE id = ?`).get(id),
      ).toEqual({ listen_room: "S" });
  });

  test("the same rows for each person and room", () => {
    const db = seeded();
    for (const room of ["R", "S"])
      for (const me of ["a@x.com", "b@x.com", "e@x.com"]) {
        const args = [room, ARGS[1]!, ARGS[2]!, me, ARGS[4]!];
        const sql = ROOM_SESSIONS_SQL.replace("LIMIT 40", "LIMIT 1000");
        expect(db.query(sql).all(...args)).toEqual(
          db.query(plain(sql)).all(...args),
        );
      }
  });
});
