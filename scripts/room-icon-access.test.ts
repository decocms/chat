// GET /api/books/<id>/icon (incident of 2026-12-21: a burst of 403s). The list of rooms open to you (src/orgRooms.ts
// orgRooms, "Da sua empresa") gives each room's icon version, and the desktop drew those icons, so the icon route
// refused every one of them and the client asked again once a minute. Whoever the list shows a room to may load its
// picture; anyone else is still refused.
//   bun test scripts/room-icon-access.test.ts
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { orgRooms, seesRoomIcon, type MyOrgs } from "../src/orgRooms";

const SCHEMA = [
  `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT, icon INTEGER, org TEXT, org_by TEXT, org_at INTEGER,
     org_id TEXT, org_open INTEGER, org_open_by TEXT, org_open_at INTEGER, dm TEXT, deleted_at INTEGER,
     archived_at INTEGER, updated_at INTEGER, private INTEGER)`,
  `CREATE TABLE members (book_id TEXT, email TEXT, PRIMARY KEY (book_id, email))`,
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
  db.run(`INSERT INTO members VALUES ('mine0000', ?)`, [ME]);
  room("bydomain", { org: "acme.com", org_at: 1 });
  room("byorg000", { org_id: "org1", org_open: 1, org_open_at: 1 });
  room("closedorg", { org_id: "org1", org_open: 0 });
  room("otherorg", { org_id: "org2", org_open: 1 });
  room("otherdom", { org: "other.com" });
  room("private0");
  return d1(db);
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
