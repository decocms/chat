// seatJoin (src/delivery.ts) finds an agent's seat by its agent (room_agents_agent_one), not by reading every seat of the
// room (room_agents_book). With room_agents_book, GET /api/books/:id/agents read ~21k rows per run in production: every
// seat of the room, removed ones included, once per candidate row.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { AGENT_ENTITY_ALTERS, AGENTS_CONN_INDEX } from "../src/agentEntity";
import { offIn, seatJoin, seatOn } from "../src/delivery";
import { ROOM_AGENTS_SCHEMA } from "../src/roomAgents";

// The tables that the seat queries read, as src/index.ts makes them (SCHEMA, ALTERS, POST_ALTERS). No ANALYZE: like
// D1, the planner has no statistics.
const SCHEMA = [
  `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT, updated_at INTEGER, archived_at INTEGER, private INTEGER)`,
  `CREATE TABLE members (book_id TEXT, email TEXT, archived_at INTEGER, PRIMARY KEY (book_id, email))`,
  `CREATE INDEX members_email ON members (email)`,
  `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, model TEXT, created_at INTEGER, seen_at INTEGER, machine_id TEXT)`,
  `CREATE INDEX agents_email ON agents (email)`,
  ...AGENT_ENTITY_ALTERS,
  AGENTS_CONN_INDEX,
  ...ROOM_AGENTS_SCHEMA,
];

// One room with many seats, most of them removed; each session (s…) has an agent (e…) with conn_id = the session.
function seeded() {
  const db = new Database(":memory:");
  for (const q of SCHEMA) db.run(q);
  const people = ["a@x.com", "b@x.com", "c@x.com"];
  const rooms = ["R", "S", "T"];
  for (const b of rooms) {
    db.run(`INSERT INTO books (id, title, updated_at) VALUES (?, ?, 1)`, [
      b,
      b,
    ]);
    for (const p of people)
      db.run(`INSERT INTO members (book_id, email) VALUES (?, ?)`, [b, p]);
  }
  let n = 0;
  for (const p of people)
    for (let s = 0; s < 30; s++) {
      const removed = s < 25 ? 1 : null;
      db.run(
        `INSERT INTO agents (id, email, client, machine_id) VALUES (?, ?, 'claude-code', ?)`,
        [`s${p}${s}`, p, `m${p}`],
      );
      db.run(
        `INSERT INTO agents (id, email, client, machine_id, conn_id) VALUES (?, ?, 'claude-code', ?, ?)`,
        [`e${p}${s}`, p, `m${p}`, `s${p}${s}`],
      );
      db.run(
        `INSERT INTO room_agents (id, email, book_id, machine_id, agent_id, name, kind, on_, removed_at) VALUES (?, ?, ?, ?, ?, ?, 'claude', ?, ?)`,
        [
          `ra${n++}`,
          p,
          rooms[s % 3]!,
          `m${p}`,
          `e${p}${s}`,
          `c${s}`,
          s % 2,
          removed,
        ],
      );
    }
  return db;
}

/** The access to ra_d in the query plan. */
const seatAccess = (db: Database, sql: string, args: (string | number)[]) =>
  db
    .query<{ detail: string }, (string | number)[]>(`EXPLAIN QUERY PLAN ${sql}`)
    .all(...args)
    .map((r) => r.detail)
    .filter((d) => / ra_d /.test(d));

/** The same query with the plain join (room_agents_book), to compare the results. */
const plain = (sql: string) => sql.replaceAll("+ra_d.book_id", "ra_d.book_id");

// The shape of GET /api/books/:id/agents (src/api.ts agentsApi): the room's sessions, each with its seat there.
const ROOM_SQL = `SELECT ag.id, ra_d.agent_id, ra_d.name, ${seatOn("?1")} AS delivers
  FROM agents ag JOIN members m ON m.email = ag.email AND m.book_id = ?1 ${seatJoin("?1")}
  WHERE ag.conn_id IS NULL ORDER BY ag.id`;
// The shape of the multi-room callers (src/agent.ts inbox, pending; src/rooms.ts): one session, each of its rooms.
const ROOMS_SQL = `SELECT b.id, ra_d.name, ${seatOn("b.id")} AS on_
  FROM members m JOIN books b ON b.id = m.book_id LEFT JOIN agents ag ON ag.id = ?1 ${seatJoin("b.id")}
  WHERE m.email = ?2 ORDER BY b.id`;

describe("seatJoin", () => {
  test("a room's sessions find their seats by agent, with the same rows", () => {
    const db = seeded();
    expect(seatAccess(db, plain(ROOM_SQL), ["R"]).join()).toContain(
      "room_agents_book",
    );
    const access = seatAccess(db, ROOM_SQL, ["R"]);
    expect(access.join()).toContain("room_agents_agent_one");
    expect(access.join()).not.toContain("room_agents_book");
    const rows = db.query(ROOM_SQL).all("R");
    expect(rows.length).toBe(90);
    expect(
      rows.filter((r) => (r as { agent_id: string | null }).agent_id).length,
    ).toBe(3);
    expect(rows).toEqual(db.query(plain(ROOM_SQL)).all("R"));
  });

  test("a session's rooms find its seat by agent, with the same rows", () => {
    const db = seeded();
    for (const s of ["sa@x.com27", "sa@x.com3", "sb@x.com28"]) {
      const access = seatAccess(db, ROOMS_SQL, [s, "a@x.com"]);
      expect(access.join()).not.toContain("room_agents_book");
      expect(db.query(ROOMS_SQL).all(s, "a@x.com")).toEqual(
        db.query(plain(ROOMS_SQL)).all(s, "a@x.com"),
      );
    }
  });

  test("offIn reads the seat by agent and gives the same answer", async () => {
    const db = seeded();
    const seen: string[] = [];
    const d1 = {
      prepare: (sql: string) => ({
        bind: (...args: unknown[]) => ({
          first: async <T>() => {
            seen.push(sql);
            return db.query(sql).get(...(args as string[])) as T | null;
          },
        }),
      }),
    };
    // Each session of a@x.com in the room of its seat: removed (no seat), off or on.
    for (let s = 0; s < 30; s++) {
      const room = ["R", "S", "T"][s % 3]!;
      const got = await offIn(d1, `sa@x.com${s}`, room);
      const sql = seen.at(-1)!;
      expect(seatAccess(db, sql, [room, `sa@x.com${s}`]).join()).not.toContain(
        "room_agents_book",
      );
      const want = db
        .query<{ d: number; name: string | null }, string[]>(plain(sql))
        .get(room, `sa@x.com${s}`);
      expect(got).toEqual(want?.d === 0 ? { name: want.name } : null);
    }
  });

  test("one room's seat lookup (lookup seat) keeps room_agents_book", () => {
    const db = seeded();
    const sql = `SELECT b.id FROM books b LEFT JOIN agents ag ON ag.id = ?1 ${seatJoin("b.id", "seat")} WHERE b.id = ?2`;
    expect(seatAccess(db, sql, ["sa@x.com27", "R"]).join()).toContain(
      "room_agents_book",
    );
  });
});
