// GET /api/books/<id>/icon (incident of 2026-12-21: a burst of 403s). The list of rooms open to you (src/orgRooms.ts
// orgRooms, "Da sua empresa") gives each room's icon version, and the desktop drew those icons, so the icon route
// refused every one of them and the client asked again once a minute. Whoever the list shows a room to may load its
// picture, and so may whoever has an invite waiting for an answer (its row shows the icon too); anyone else is still
// refused. A changed icon reaches everyone who draws it from their /api/me (roomIconAudience), and a room archived only
// for you carries its icon too (ARCHIVED_SQL).
//   bun test scripts/room-icon-access.test.ts
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { knownRoomIcon } from "../shared/avatar";
import { ARCHIVED_SQL } from "../src/archived";
import { orgRooms, roomIconAudience, seesRoomIcon, type MyOrgs } from "../src/orgRooms";

const SCHEMA = [
  `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT, icon INTEGER, org TEXT, org_by TEXT, org_at INTEGER,
     org_id TEXT, org_open INTEGER, org_open_by TEXT, org_open_at INTEGER, dm TEXT, deleted_at INTEGER,
     archived_at INTEGER, updated_at INTEGER, private INTEGER, folder TEXT, summary TEXT, grp INTEGER)`,
  `CREATE TABLE members (book_id TEXT, email TEXT, archived_at INTEGER, PRIMARY KEY (book_id, email))`,
  `CREATE TABLE invites (book_id TEXT, email TEXT, inviter TEXT, created_at INTEGER, declined_at INTEGER,
     PRIMARY KEY (book_id, email))`,
  `CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, org_seen_at INTEGER)`,
  `CREATE TABLE org_domains (alias TEXT PRIMARY KEY, canonical TEXT NOT NULL, token TEXT NOT NULL, added_by TEXT,
     added_at INTEGER, verified_at INTEGER)`,
];

/** D1's prepare/bind/first/all/run over bun:sqlite. */
function d1(db: Database) {
  const statement = (sql: string, args: unknown[] = []) => ({
    bind: (...values: unknown[]) => statement(sql, values),
    first: async () => db.query(sql).get(...(args as never[])) ?? null,
    all: async () => ({ results: db.query(sql).all(...(args as never[])) }),
    run: async () => db.query(sql).run(...(args as never[])),
  });
  return { prepare: (sql: string) => statement(sql) } as unknown as D1Database;
}

/** The members query of src/rooms.ts isMember (a plain room). */
const isMember = async (db: D1Database, id: string, email: string) =>
  !!(await db.prepare(`SELECT 1 FROM members WHERE book_id = ? AND email = ?`).bind(id, email).first());

const ME = "ana@acme.com";
const myOrgs: MyOrgs = async () => [{ id: "org1", name: "Acme" }];

function seeded() {
  const db = new Database(":memory:");
  for (const q of SCHEMA) db.run(q);
  const room = (id: string, cols: Record<string, unknown> = {}) => {
    const all = { id, title: id, icon: 7, updated_at: 1, ...cols };
    const keys = Object.keys(all);
    db.run(`INSERT INTO books (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`, Object.values(all) as never[]);
  };
  room("mine0000");
  db.run(`INSERT INTO members (book_id, email) VALUES ('mine0000', ?)`, [ME]);
  room("bydomain", { org: "acme.com", org_at: 1 });
  room("byorg000", { org_id: "org1", org_open: 1, org_open_at: 1 });
  room("closedorg", { org_id: "org1", org_open: 0 });
  room("otherorg", { org_id: "org2", org_open: 1 });
  room("otherdom", { org: "other.com" });
  room("private0");
  room("invited0");
  db.run(`INSERT INTO members (book_id, email) VALUES ('invited0', 'bob@acme.com')`);
  db.run(`INSERT INTO invites (book_id, email, inviter, created_at) VALUES ('invited0', ?, 'bob@acme.com', 1)`, [ME]);
  room("declined");
  db.run(`INSERT INTO invites VALUES ('declined', ?, 'bob@acme.com', 1, 2)`, [ME]);
  room("shelved0", { icon: 9 });
  db.run(`INSERT INTO members (book_id, email, archived_at) VALUES ('shelved0', ?, 5)`, [ME]);
  return Object.assign(d1(db), { raw: db });
}

describe("a room's icon", () => {
  test("its members load it", async () => {
    expect(await seesRoomIcon(seeded(), "mine0000", ME, isMember, myOrgs)).toBe(true);
  });

  test("a room open to your company or to your deco organization: you load it before joining", async () => {
    const db = seeded();
    expect(await seesRoomIcon(db, "bydomain", ME, isMember, myOrgs)).toBe(true);
    expect(await seesRoomIcon(db, "byorg000", ME, isMember, myOrgs)).toBe(true);
  });

  test("a private room, another company's or another organization's: refused", async () => {
    const db = seeded();
    for (const id of ["private0", "otherdom", "otherorg", "closedorg"])
      expect(await seesRoomIcon(db, id, ME, isMember, myOrgs)).toBe(false);
    expect(await seesRoomIcon(db, "bydomain", "bob@gmail.com", isMember, myOrgs)).toBe(false);
  });

  test("an invite waiting for your answer: you load its icon before joining; a declined one: refused", async () => {
    const db = seeded();
    expect(await seesRoomIcon(db, "invited0", ME, isMember, myOrgs)).toBe(true);
    expect(await seesRoomIcon(db, "declined", ME, isMember, myOrgs)).toBe(false);
    expect(await seesRoomIcon(db, "invited0", "eve@acme.com", isMember, myOrgs)).toBe(false);
  });

  test("a changed icon reaches its members and the people invited to it, not a declined invite", async () => {
    const db = seeded();
    expect((await roomIconAudience(db, "invited0")).sort()).toEqual(["ana@acme.com", "bob@acme.com"]);
    expect(await roomIconAudience(db, "mine0000")).toEqual([ME]);
    expect(await roomIconAudience(db, "declined")).toEqual([]);
  });

  test("a room archived only for you carries its icon", async () => {
    const db = seeded();
    const rows = db.raw.query(ARCHIVED_SQL).all(ME, "Você") as { id: string; icon: number | null }[];
    expect(rows.map((r) => [r.id, r.icon])).toEqual([["shelved0", 9]]);
  });

  test("every icon that the list of rooms open to you gives is one you may load", async () => {
    const db = seeded();
    const { rooms } = await orgRooms(db, ME, 2, myOrgs);
    expect(rooms.map((r) => r.id).sort()).toEqual(["bydomain", "byorg000"]);
    for (const r of rooms) {
      expect(r.icon).toBe(7);
      expect(await seesRoomIcon(db, r.id, ME, isMember, myOrgs)).toBe(true);
    }
  });
});

describe("the icon of the room you have open", () => {
  const mine = [{ id: "mine0000", icon: 3 }, { id: "plain000", icon: null }];
  const company = [{ id: "bydomain", icon: 7 }, { id: "mine0000", icon: 1 }];

  test("your rooms first, then the rooms open to your company (a room opened from the list before joining)", () => {
    expect(knownRoomIcon("mine0000", mine, company)).toBe(3);
    expect(knownRoomIcon("bydomain", mine, company)).toBe(7);
    expect(knownRoomIcon("bydomain", undefined, company)).toBe(7);
  });

  test("a room of yours without an icon stays without one; a room no list has: none", () => {
    expect(knownRoomIcon("plain000", mine, company)).toBe(null);
    expect(knownRoomIcon("nowhere0", mine, company)).toBe(null);
  });
});
