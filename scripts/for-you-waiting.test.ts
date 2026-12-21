// FOR_YOU_WAITING_SQL (src/forYou.ts, the first page of GET /api/inbox/threads) reads the person's waits once, not once
// per open row. Before, a JOIN on waits read all the person's waits (waits_email) for each open for_you row, and DISTINCT
// removed the duplicates: ~160k rows per call in production for a person with ~550 open rows and ~840 waits.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import {
  FOR_YOU_ROOM_WAITING_SQL,
  FOR_YOU_SCHEMA,
  FOR_YOU_WAITING_SQL,
} from "../src/forYou";

// The tables that the query reads, as src/index.ts makes them. No ANALYZE: like D1, the planner has no statistics.
const SCHEMA = [
  `CREATE TABLE users (email TEXT PRIMARY KEY, created_at INTEGER, name TEXT)`,
  `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT, archived_at INTEGER, deleted_at INTEGER)`,
  `CREATE TABLE members (book_id TEXT, email TEXT, archived_at INTEGER, PRIMARY KEY (book_id, email))`,
  `CREATE INDEX members_email ON members (email)`,
  `CREATE TABLE waits (book_id TEXT, ref TEXT, email TEXT, thread TEXT, topic TEXT, author TEXT, text TEXT, ts INTEGER,
    about TEXT, via TEXT, last_id INTEGER, PRIMARY KEY (book_id, ref, email))`,
  `CREATE INDEX waits_email ON waits (email, ts)`,
  ...FOR_YOU_SCHEMA,
];

/** The query as it was: JOIN on waits, then DISTINCT. */
const before = (room: boolean) =>
  `SELECT DISTINCT f.*, b.title AS room, u.name AS last_author_name, coalesce(follow.revision, follow.marker) AS follow_revision FROM for_you f
  JOIN members m ON m.book_id = f.book_id AND m.email = f.email
  JOIN books b ON b.id = f.book_id
  JOIN waits w ON w.book_id = f.book_id AND w.thread = f.thread AND w.email = f.email
  LEFT JOIN users u ON u.email = f.last_author
  LEFT JOIN thread_dismissals follow
    ON follow.book_id = f.book_id AND follow.thread = f.thread AND follow.email = f.email
  WHERE f.email = ?1 AND f.done = 0 AND m.archived_at IS NULL AND b.archived_at IS NULL AND b.deleted_at IS NULL AND coalesce(follow.dismissed, 0) = 0
    ${room ? "AND f.book_id = ?2" : ""}
    AND (w.ref LIKE 'u%' OR w.ref LIKE 't%' OR w.ref LIKE 'a%' OR w.ref LIKE 'b%' OR w.ref LIKE 'c%')
  ORDER BY f.ts DESC LIMIT 100`;

/** Three people in six rooms (one archived for a, one deleted), 80 threads each; each thread has 0 to 4 waits of
 *  each kind of ref (m… does not count), some threads are done or dismissed. Each row has its own ts: the order of
 *  rows with the same ts is not defined, before or after. */
function seeded() {
  const db = new Database(":memory:");
  for (const q of SCHEMA) db.run(q);
  const people = ["a@x.com", "b@x.com", "c@x.com"];
  for (const p of people)
    db.run(`INSERT INTO users (email, name) VALUES (?, ?)`, [p, p[0]!]);
  for (let r = 0; r < 6; r++) {
    db.run(`INSERT INTO books (id, title, deleted_at) VALUES (?, ?, ?)`, [
      `R${r}`,
      `room ${r}`,
      r === 5 ? 1 : null,
    ]);
    for (const p of people)
      db.run(
        `INSERT INTO members (book_id, email, archived_at) VALUES (?, ?, ?)`,
        [`R${r}`, p, r === 4 && p === "a@x.com" ? 1 : null],
      );
  }
  const refs = ["u", "t", "a", "b", "c", "m"];
  let ts = 1000;
  for (let r = 0; r < 6; r++)
    for (let t = 0; t < 80; t++)
      for (const [i, p] of people.entries()) {
        const book = `R${r}`,
          thread = `th${t}`,
          n = (t + i + r) % 5;
        db.run(
          `INSERT INTO for_you (book_id, thread, email, why, topic, last_author, ts, done) VALUES (?, ?, ?, '[]', ?, ?, ?, ?)`,
          [
            book,
            thread,
            p,
            `topic ${t}`,
            people[t % 3],
            ts++,
            t % 13 === 0 ? 1 : 0,
          ],
        );
        if (t % 17 === 0)
          db.run(
            `INSERT INTO thread_dismissals (book_id, thread, email, marker, dismissed, revision) VALUES (?, ?, ?, 1, ?, 2)`,
            [book, thread, p, t % 2],
          );
        for (let k = 0; k < n; k++)
          db.run(
            `INSERT INTO waits (book_id, ref, email, thread, ts) VALUES (?, ?, ?, ?, ?)`,
            [book, `${refs[(t + k) % refs.length]}${t}-${k}`, p, thread, ts],
          );
      }
  return db;
}

const plan = (db: Database, sql: string, args: string[]) =>
  db
    .query<{ detail: string }, string[]>(`EXPLAIN QUERY PLAN ${sql}`)
    .all(...args)
    .map((r) => r.detail)
    .join("\n");

describe("FOR_YOU_WAITING_SQL", () => {
  test("the JOIN read the person's waits once per open row, with DISTINCT", () => {
    const text = plan(seeded(), before(false), ["a@x.com"]);
    expect(text).toContain("SEARCH w USING INDEX waits_email (email=?)");
    expect(text).toContain("USE TEMP B-TREE FOR DISTINCT");
  });

  test("it reads the waits once (a list subquery) and the open rows in order, no DISTINCT", () => {
    for (const [sql, args] of [
      [FOR_YOU_WAITING_SQL, ["a@x.com"]],
      [FOR_YOU_ROOM_WAITING_SQL, ["a@x.com", "R1"]],
    ] as const) {
      const text = plan(seeded(), sql, [...args]);
      expect(sql).not.toContain("DISTINCT");
      expect(text).toContain("LIST SUBQUERY");
      expect(text).not.toContain("CORRELATED");
      expect(text).toContain("SEARCH w USING INDEX waits_email (email=?)");
      expect(text).toMatch(
        /SEARCH f USING INDEX (for_you_email \(email=\? AND done=\?\)|for_you_room_page \(email=\? AND book_id=\? AND done=\?\))/,
      );
      expect(text).not.toContain("DISTINCT");
      expect(text).not.toMatch(/\bSCAN\b/);
    }
  });

  test("it gives the same rows as the JOIN with DISTINCT", () => {
    const db = seeded();
    for (const p of ["a@x.com", "b@x.com", "c@x.com", "z@x.com"]) {
      const rows = db.query(FOR_YOU_WAITING_SQL).all(p);
      expect(rows).toEqual(db.query(before(false)).all(p));
      if (p !== "z@x.com") expect(rows.length).toBe(100);
      // Without the LIMIT too.
      const all = (sql: string) =>
        db.query(sql.replace("LIMIT 100", "LIMIT 10000")).all(p);
      const every = all(FOR_YOU_WAITING_SQL);
      expect(every).toEqual(all(before(false)));
      if (p !== "z@x.com") expect(every.length).toBeGreaterThan(100);
      for (let r = 0; r < 6; r++)
        expect(db.query(FOR_YOU_ROOM_WAITING_SQL).all(p, `R${r}`)).toEqual(
          db.query(before(true)).all(p, `R${r}`),
        );
    }
  });
});
