// /api/me's two facts for the rail's active rooms (src/railActivity.ts): agent_on (one of your live seats in the room is
// switched on) and posted_at (when you last wrote there). Run on SQLite with the tables as src/index.ts makes them.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { AGENT_ON_SQL, POSTED_AT_ALTER, POSTED_SQL } from "../src/railActivity";
import { ROOM_AGENTS_SCHEMA } from "../src/roomAgents";
import {
  ACTIVE_POST_MS,
  foldQuiet,
  isActiveRoom,
} from "../web/features/app-navigation/railActivity";
import type { RoomSummary } from "../web/features/home/model";

function seeded() {
  const db = new Database(":memory:");
  db.run(`CREATE TABLE books (id TEXT PRIMARY KEY)`);
  db.run(
    `CREATE TABLE members (book_id TEXT, email TEXT, PRIMARY KEY (book_id, email))`,
  );
  db.run(POSTED_AT_ALTER);
  for (const q of ROOM_AGENTS_SCHEMA) db.run(q);
  for (const id of ["on", "off", "removed", "other", "none"]) {
    db.run(`INSERT INTO books (id) VALUES (?)`, [id]);
    db.run(`INSERT INTO members (book_id, email) VALUES (?, ?)`, [
      id,
      "a@x.com",
    ]);
    db.run(`INSERT INTO members (book_id, email) VALUES (?, ?)`, [
      id,
      "b@x.com",
    ]);
  }
  const seat = db.query(
    `INSERT INTO room_agents (id, email, book_id, agent_id, name, kind, on_, removed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  // "on": one seat off, one on (a sandbox's). "off": only off. "removed": on, but removed. "other": b's agent is on.
  seat.run("s1", "a@x.com", "on", "g1", "claude", "claude", 0, null);
  seat.run("s2", "a@x.com", "on", "g2", "sandbox", "sandbox", 1, null);
  seat.run("s3", "a@x.com", "off", "g3", "claude", "claude", 0, null);
  seat.run("s4", "a@x.com", "removed", "g4", "claude", "claude", 1, 123);
  seat.run("s5", "b@x.com", "other", "g5", "claude", "claude", 1, null);
  return db;
}

const rows = (db: Database, email: string) =>
  Object.fromEntries(
    db
      .query<
        { id: string; agent_on: number; posted_at: number | null },
        [string]
      >(
        `SELECT b.id, ${AGENT_ON_SQL} AS agent_on, m.posted_at FROM books b JOIN members m ON m.book_id = b.id WHERE m.email = ?`,
      )
      .all(email)
      .map((row) => [row.id, row]),
  );

describe("rail activity", () => {
  test("agent_on: one of your live seats is on", () => {
    const mine = rows(seeded(), "a@x.com");
    expect(mine.on!.agent_on).toBe(1);
    expect(mine.off!.agent_on).toBe(0);
    expect(mine.removed!.agent_on).toBe(0);
    expect(mine.other!.agent_on).toBe(0);
    expect(mine.none!.agent_on).toBe(0);
    expect(rows(seeded(), "b@x.com").other!.agent_on).toBe(1);
  });
  test("posted_at: only the writer's row, in that room", () => {
    const db = seeded();
    expect(rows(db, "a@x.com").on!.posted_at).toBeNull();
    db.query(POSTED_SQL).run(1000, "on", "a@x.com");
    db.query(POSTED_SQL).run(2000, "on", "a@x.com");
    expect(rows(db, "a@x.com").on!.posted_at).toBe(2000);
    expect(rows(db, "a@x.com").off!.posted_at).toBeNull();
    expect(rows(db, "b@x.com").on!.posted_at).toBeNull();
  });
});

// The rule the rail draws with (web/features/app-navigation/railActivity.ts): active rooms stay, the others fold.
const NOW = 10 * ACTIVE_POST_MS;
const quiet = { open: false, row: null, now: NOW };
const room = (fields: Partial<RoomSummary> = {}) =>
  ({ agent_on: 0, favorite_at: null, posted_at: null, ...fields }) as Pick<
    RoomSummary,
    "agent_on" | "favorite_at" | "posted_at"
  >;
const row = (
  fields: Partial<{
    unread: boolean;
    red: number;
    news: "human" | "agent" | null;
  }>,
) => ({
  unread: false,
  red: 0,
  news: null,
  ...fields,
});

describe("active rooms", () => {
  test("each reason keeps a room on the rail", () => {
    expect(isActiveRoom(room({ agent_on: 1 }), quiet)).toBe(true);
    expect(isActiveRoom(room({ favorite_at: 5 }), quiet)).toBe(true);
    expect(isActiveRoom(room(), { ...quiet, row: row({ unread: true }) })).toBe(
      true,
    );
    expect(isActiveRoom(room(), { ...quiet, row: row({ red: 1 }) })).toBe(true);
    expect(
      isActiveRoom(room(), { ...quiet, row: row({ news: "human" }) }),
    ).toBe(true);
    expect(isActiveRoom(room(), { ...quiet, open: true })).toBe(true);
    expect(
      isActiveRoom(room({ posted_at: NOW - ACTIVE_POST_MS + 1 }), quiet),
    ).toBe(true);
  });
  test("a room with none of them is quiet", () => {
    expect(isActiveRoom(room(), quiet)).toBe(false);
    expect(isActiveRoom(room(), { ...quiet, row: row({}) })).toBe(false);
    expect(isActiveRoom(room({ agent_on: 0, favorite_at: 0 }), quiet)).toBe(
      false,
    );
    expect(isActiveRoom(room({ posted_at: NOW - ACTIVE_POST_MS }), quiet)).toBe(
      false,
    );
    // An older server: no agent_on, no posted_at.
    expect(isActiveRoom({ favorite_at: null }, quiet)).toBe(false);
  });
  test("a fold keeps the order, and opens in place", () => {
    const rooms = ["a", "b", "c", "d"];
    const active = (id: string) => id === "b" || id === "d";
    expect(foldQuiet(rooms, active, false)).toEqual({
      shown: ["b", "d"],
      quiet: 2,
    });
    expect(foldQuiet(rooms, active, true)).toEqual({ shown: rooms, quiet: 2 });
    expect(foldQuiet(rooms, () => true, false)).toEqual({
      shown: rooms,
      quiet: 0,
    });
  });
});
