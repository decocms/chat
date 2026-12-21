// GET /api/me's D1 load (incident of 2026-12-21, D1 overloaded): the DM lookup reads by index, and the misses of
// one person for one cache generation share one D1 read (src/meFlights.ts).
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { BOOKS_DM_INDEX, DM_BOOKS_SQL } from "../src/dm";
import { MeFlights } from "../src/meFlights";
import { keptMembers, MEMBERS_OF_SQL, putKind } from "../src/meKeep";

// The columns that the reads use, as src/index.ts makes them. No ANALYZE: like D1, the planner has no statistics.
const SCHEMA = [
  `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT, org TEXT, dm TEXT, deleted_at INTEGER)`,
  `CREATE INDEX books_org ON books (org)`,
  `CREATE TABLE members (book_id TEXT, email TEXT, PRIMARY KEY (book_id, email))`,
  `CREATE INDEX members_email ON members (email)`,
  BOOKS_DM_INDEX,
];

/** 300 rooms and 300 DMs, as production has about 330 of each. */
function seeded() {
  const db = new Database(":memory:");
  for (const q of SCHEMA) db.run(q);
  for (let i = 0; i < 300; i++) {
    db.run(`INSERT INTO books (id, title, org) VALUES (?, ?, 'x.com')`, [
      `r${i}`,
      `room ${i}`,
    ]);
    db.run(`INSERT INTO books (id, dm) VALUES (?, ?)`, [
      `dm${i}`,
      `a@x.com\np${i}@x.com`,
    ]);
  }
  return db;
}

const plan = (db: Database, sql: string, ...binds: string[]) =>
  db
    .query<{ detail: string }, string[]>(`EXPLAIN QUERY PLAN ${sql}`)
    .all(...binds)
    .map((r) => r.detail)
    .join("\n");

describe("the DM lookup of /api/me (src/dm.ts dmIds)", () => {
  test("reads the DMs by their pair, not every room", () => {
    const db = seeded();
    const p = plan(db, DM_BOOKS_SQL, "[]");
    expect(p).toContain("USING INDEX books_dm (dm=?)");
    expect(p).not.toMatch(/SCAN books\b/);
  });

  test("finds the DMs that exist and only them", () => {
    const db = seeded();
    const rows = db
      .query<{ id: string; dm: string }, string[]>(DM_BOOKS_SQL)
      .all(JSON.stringify(["a@x.com\np7@x.com", "a@x.com\nnobody@x.com"]));
    expect(rows).toEqual([{ id: "dm7", dm: "a@x.com\np7@x.com" }]);
  });

  test("a `dm IS NULL` filter keeps its own index (the index holds only DMs)", () => {
    const db = seeded();
    const p = plan(
      db,
      `SELECT id FROM books WHERE org = ? AND dm IS NULL AND deleted_at IS NULL`,
      "x.com",
    );
    expect(p).toContain("books_org");
    expect(p).not.toContain("books_dm");
  });
});

describe("MeFlights: one D1 read per person and cache generation", () => {
  const answer = { body: '{"email":"a@x.com"}', lang: "pt" };

  test("the first miss reads; the next ones get its answer", async () => {
    const f = new MeFlights(1_000);
    expect(f.join(5, 0)).toBeNull();
    const second = f.join(5, 10);
    const third = f.join(5, 20);
    expect(second).not.toBeNull();
    f.land(5, answer);
    expect(await second).toEqual(answer);
    expect(await third).toEqual(answer);
  });

  test("a newer generation reads again: an answer is never shared across a poke", async () => {
    const f = new MeFlights(1_000);
    expect(f.join(5, 0)).toBeNull();
    expect(f.join(6, 10)).toBeNull();
    const waiting = f.join(6, 20);
    f.land(5, answer);
    f.land(6, { ...answer, body: "{}" });
    expect(await waiting).toEqual({ ...answer, body: "{}" });
  });

  test("a read that never lands lets the waiters read after ttl, and the next miss leads", async () => {
    const f = new MeFlights(30);
    const now = Date.now();
    expect(f.join(1, now)).toBeNull();
    expect(await f.join(1, now)).toBeNull();
    expect(f.join(1, now + 30)).toBeNull();
  });

  test("an answer that lands after its flight expired changes nothing", () => {
    const f = new MeFlights(30);
    expect(f.join(1, 0)).toBeNull();
    expect(f.join(2, 100)).toBeNull();
    f.land(1, answer);
    expect(f.join(1, 100)).toBeNull();
  });
});

describe("the structure /api/me keeps across activity pokes (src/meKeep.ts)", () => {
  test("an answer read with no poke since is the cached answer", () => {
    expect(putKind({ gen: 4, pgen: 1 }, { gen: 4, pgen: 1 }, undefined)).toBe("fresh");
  });

  test("only activity pokes during the read: its people and member lists are kept, never served as a hit", () => {
    expect(putKind({ gen: 4, pgen: 1 }, { gen: 7, pgen: 1 }, undefined)).toBe("structure");
    // over an older structure-only answer, or the one an activity poke marked stale
    expect(putKind({ gen: 4, pgen: 1 }, { gen: 7, pgen: 1 }, { stale: true, gen: 2 })).toBe("structure");
    expect(putKind({ gen: 4, pgen: 1 }, { gen: 7, pgen: 1 }, { stale: true })).toBe("structure");
  });

  test("a structure poke (a join, a leave, a profile) during the read drops it", () => {
    expect(putKind({ gen: 4, pgen: 1 }, { gen: 5, pgen: 2 }, undefined)).toBe("drop");
  });

  test("a newer answer stays: a cached hit, or a structure answer read later", () => {
    expect(putKind({ gen: 4, pgen: 1 }, { gen: 7, pgen: 1 }, { gen: undefined })).toBe("drop");
    expect(putKind({ gen: 4, pgen: 1 }, { gen: 7, pgen: 1 }, { stale: true, gen: 6 })).toBe("drop");
  });

  test("a read without a structure generation (an older Person DO) keeps only a fresh answer", () => {
    expect(putKind({ gen: 4, pgen: null }, { gen: 4, pgen: 0 }, undefined)).toBe("fresh");
    expect(putKind({ gen: 4, pgen: null }, { gen: 5, pgen: 0 }, undefined)).toBe("drop");
  });

  test("reads each room's member list from a kept answer", () => {
    const kept = keptMembers({
      books: [
        { id: "r1", members: "a@x.com,b@x.com" },
        { id: "r2", members: null },
        { id: 3, members: "bad" },
      ],
    });
    expect(kept).toEqual(new Map([["r1", "a@x.com,b@x.com"], ["r2", null]]));
    expect(keptMembers([{ email: "a@x.com" }])).toBeNull();
    expect(keptMembers(null)).toBeNull();
  });

  test("reads the member lists of the rooms it lacks by the members key", () => {
    const db = seeded();
    db.run(`INSERT INTO members VALUES ('r1', 'a@x.com'), ('r1', 'b@x.com'), ('r2', 'a@x.com'), ('r3', 'c@x.com')`);
    const rows = db
      .query<{ book_id: string; members: string }, string[]>(MEMBERS_OF_SQL)
      .all(JSON.stringify(["r1", "r2", "gone"]));
    expect(
      rows.map((r) => [r.book_id, r.members.split(",").sort().join(",")]),
    ).toEqual([
      ["r1", "a@x.com,b@x.com"],
      ["r2", "a@x.com"],
    ]);
    const p = plan(db, MEMBERS_OF_SQL, "[]");
    expect(p).not.toMatch(/SCAN members\b/);
  });
});

test("an older structure read never replaces a newer answer that an activity poke made stale", () => {
  expect(putKind({ gen: 3, pgen: 1 }, { gen: 5, pgen: 1 }, { stale: true, gen: 4 })).toBe("drop");
});
