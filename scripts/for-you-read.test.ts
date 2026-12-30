// The Inbox's read point (src/forYou.ts for_you.read_id, decision B of #1505: a thread is bold when it has anything new
// since you read it, everywhere). Each row carries its person's read point, so the Inbox's reads get it from the row they
// already read: no join, no per-row query, and never a read of all the person's reads.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import {
  FOR_YOU_PAGE_SQL,
  FOR_YOU_READ_SQL,
  FOR_YOU_ROOM_PAGE_SQL,
  FOR_YOU_ROOM_WAITING_SQL,
  FOR_YOU_SCHEMA,
  FOR_YOU_WAITING_SQL,
  forYouReadStatement,
  forYouStatements,
  inboxThread,
  type ForYouHead,
  type ForYouRow,
} from "../src/forYou";

// The tables that the reads use, as src/index.ts makes them. No ANALYZE: like D1, the planner has no statistics.
// `reads` is not a D1 table: it is the shape that a join to a table of read points would have (the guard's example).
const SCHEMA = [
  `CREATE TABLE users (email TEXT PRIMARY KEY, created_at INTEGER, name TEXT)`,
  `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT, archived_at INTEGER, deleted_at INTEGER)`,
  `CREATE TABLE members (book_id TEXT, email TEXT, archived_at INTEGER, PRIMARY KEY (book_id, email))`,
  `CREATE INDEX members_email ON members (email)`,
  `CREATE TABLE waits (book_id TEXT, ref TEXT, email TEXT, thread TEXT, topic TEXT, author TEXT, text TEXT, ts INTEGER,
    about TEXT, via TEXT, last_id INTEGER, PRIMARY KEY (book_id, ref, email))`,
  `CREATE INDEX waits_email ON waits (email, ts)`,
  ...FOR_YOU_SCHEMA,
  `CREATE TABLE reads (book_id TEXT, thread TEXT, email TEXT, last_id INTEGER)`,
  `CREATE INDEX reads_email ON reads (email)`,
];

/** Two people in three rooms, 60 threads each; a row's read point is behind its last line in every third thread. */
function seeded() {
  const db = new Database(":memory:");
  for (const q of SCHEMA) db.run(q);
  const people = ["a@x.com", "b@x.com"];
  let ts = 1000;
  for (let r = 0; r < 3; r++) {
    db.run(`INSERT INTO books (id, title) VALUES (?, ?)`, [
      `R${r}`,
      `room ${r}`,
    ]);
    for (const p of people) {
      db.run(`INSERT INTO members (book_id, email) VALUES (?, ?)`, [
        `R${r}`,
        p,
      ]);
      for (let t = 0; t < 60; t++) {
        const last = 100 + t;
        db.run(
          `INSERT INTO for_you (book_id, thread, email, why, topic, last_id, last_author, ts, done, read_id)
           VALUES (?, ?, ?, '["wrote"]', ?, ?, 'z@x.com', ?, 0, ?)`,
          [
            `R${r}`,
            `th${t}`,
            p,
            `topic ${t}`,
            last,
            ts++,
            t % 3 ? last : last - 1,
          ],
        );
        db.run(
          `INSERT INTO reads (book_id, thread, email, last_id) VALUES (?, ?, ?, ?)`,
          [`R${r}`, `th${t}`, p, last],
        );
        if (t % 5 === 0)
          db.run(
            `INSERT INTO waits (book_id, ref, email, thread, ts) VALUES (?, ?, ?, ?, ?)`,
            [`R${r}`, `uth${t}`, p, `th${t}`, ts],
          );
      }
    }
  }
  return db;
}

const plan = (db: Database, sql: string, args: (string | number | null)[]) =>
  db
    .query<{ detail: string }, (string | number | null)[]>(
      `EXPLAIN QUERY PLAN ${sql}`,
    )
    .all(...args)
    .map((r) => r.detail);

/** The plan's reads of many rows by an email alone (`(email=?)` on an index that is not unique): only the waits' list
 *  subquery may (the for_you index also has `done`; a user's name is one row by its key). Another one would read all
 *  of the person's rows of a table, once per row. */
const readsByPerson = (lines: readonly string[]) =>
  lines.filter(
    (line) =>
      /USING (COVERING )?INDEX \w+ \(email=\?\)/.test(line) &&
      !/USING (COVERING )?INDEX sqlite_autoindex_/.test(line) &&
      !/^SEARCH w USING INDEX waits_email \(email=\?\)$/.test(line),
  );

const READS: [string, string, (string | number | null)[]][] = [
  ["page", FOR_YOU_PAGE_SQL, ["a@x.com", null, "", "", 10]],
  ["room page", FOR_YOU_ROOM_PAGE_SQL, ["a@x.com", null, "", "", 10, "R1"]],
  ["waiting", FOR_YOU_WAITING_SQL, ["a@x.com"]],
  ["room waiting", FOR_YOU_ROOM_WAITING_SQL, ["a@x.com", "R1"]],
  ["whole list", FOR_YOU_READ_SQL, ["a@x.com", 0, 200]],
];

describe("the Inbox's read point", () => {
  test("a join to a table of read points by the person's email reads all their reads, once per row: the guard sees it", () => {
    const joined = FOR_YOU_PAGE_SQL.replace(
      "SELECT f.*,",
      "SELECT f.*, (SELECT max(r.last_id) FROM reads r WHERE r.email = f.email AND r.book_id = f.book_id AND r.thread = f.thread) AS read_point,",
    );
    const lines = plan(seeded(), joined, ["a@x.com", null, "", "", 10]);
    expect(lines.join("\n")).toContain("CORRELATED SCALAR SUBQUERY");
    expect(readsByPerson(lines)).toEqual([
      "SEARCH r USING INDEX reads_email (email=?)",
    ]);
  });

  test("every Inbox read gets the read point from its own row: no other read by the person, no scan", () => {
    for (const [name, sql, args] of READS) {
      const lines = plan(seeded(), sql, args);
      expect(sql, name).toContain("f.*");
      expect(readsByPerson(lines), name).toEqual([]);
      expect(lines.join("\n"), name).not.toMatch(/\bSCAN\b/);
      expect(lines.join("\n"), name).not.toContain("CORRELATED");
      expect(lines.join("\n"), name).toMatch(
        /SEARCH f USING INDEX (for_you_email|for_you_room_page) \(email=\? AND/,
      );
    }
  });

  test("each row has its read point, and the API sends it", () => {
    const db = seeded();
    const rows = db
      .query<ForYouRow, (string | number | null)[]>(FOR_YOU_PAGE_SQL)
      .all("a@x.com", null, "", "", 50);
    expect(rows.length).toBe(50);
    for (const row of rows) {
      const t = Number(row.thread.slice(2));
      const thread = inboxThread(row);
      expect(thread.read_id).toBe(t % 3 ? 100 + t : 99 + t);
      expect(thread.last?.id).toBe(100 + t);
    }
    expect(inboxThread({ ...rows[0]!, read_id: null }).read_id).toBeUndefined();
  });
});

/** A D1 stand-in over bun:sqlite: prepare/bind/run, enough for the room's statements. */
function d1(db: Database) {
  const statement = (sql: string, args: unknown[] = []) => ({
    sql,
    args,
    bind: (...values: unknown[]) => statement(sql, values),
    all: () => db.query(sql).all(...(args as never[])),
  });
  return { prepare: (sql: string) => statement(sql) };
}

describe("the room writes the read point", () => {
  const head: ForYouHead = {
    topic: "Contrato",
    creator: "a@x.com",
    creator_agent: 0,
    creator_via: null,
    last_id: 9,
    last_author: "b@x.com",
    last_kind: null,
    last_name: null,
    last_via: null,
    last_text: "revisei", // raw-text: a test head
    ts: 1,
    done: 0,
    status: "todo",
    tasks_done: 0,
    tasks_total: 0,
  };
  const readOf = (db: Database, email: string) =>
    db
      .query<{ read_id: number | null }, [string]>(
        `SELECT read_id FROM for_you WHERE book_id = 'R0' AND thread = 'th' AND email = ?`,
      )
      .get(email)?.read_id;
  test("a new row has the person's read point; a later write never takes it back", () => {
    const db = seeded();
    const DB = d1(db) as unknown as D1Database;
    const write = (
      people: { email: string; why: string; read: number | null }[],
    ) => {
      for (const s of forYouStatements(DB, "R0", "th", head, {
        headChanged: true,
        people,
      }) as unknown as { all(): unknown }[])
        s.all();
    };
    write([
      { email: "a@x.com", why: '["wrote"]', read: 5 },
      { email: "b@x.com", why: '["wrote"]', read: null },
    ]);
    expect(readOf(db, "a@x.com")).toBe(5);
    expect(readOf(db, "b@x.com")).toBeNull();
    write([{ email: "a@x.com", why: '["wrote","mentioned"]', read: 3 }]);
    expect(readOf(db, "a@x.com")).toBe(5);
    write([{ email: "a@x.com", why: '["mentioned","wrote"]', read: null }]);
    expect(readOf(db, "a@x.com")).toBe(5);
    const read = (email: string, id: number) =>
      (
        forYouReadStatement(DB, "R0", "th", email, id) as unknown as {
          all(): unknown;
        }
      ).all();
    read("a@x.com", 9);
    expect(readOf(db, "a@x.com")).toBe(9);
    read("a@x.com", 7);
    expect(readOf(db, "a@x.com")).toBe(9);
    read("b@x.com", 4);
    expect(readOf(db, "b@x.com")).toBe(4);
  });
});
