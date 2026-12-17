// The red number (shared/needsYou.ts), notification = unread (Gimenes, 04/12): 1 per conversation unread for you (a
// u wait). A mention (m), an answer (r), a task in review (t), your agent's question (a, b) and your thread (e) are not
// in it. The server's SQL (src/rooms.ts NEEDS_YOU_SQL, sent as /api/me `counts`) gives the same numbers as the shared
// function, with no cap: 70 rooms with an unread conversation each still add up to 70; an archived room is out.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import {
  needsYou,
  needsYouCounts,
  roomNeedsYou,
  totalNeedsYou,
  withoutHidden,
  type NeedsYouWait,
} from "../shared/needsYou";
mock.module("cloudflare:workers", () => ({
  DurableObject: class {},
  WorkerEntrypoint: class {},
  env: {},
}));
const { NEEDS_YOU_SQL, waitCountsFor } = await import("../src/rooms");

const w = (
  ref: string,
  thread = "main",
  book_id = "r1",
  text = "",
  author = "ana@example.com",
): NeedsYouWait => ({ book_id, thread, ref, text, author });

test("a conversation unread for you counts 1; nothing else does", () => {
  expect(needsYou([w("umain")])).toBe(1);
  expect(needsYou([w("ue1", "e1"), w("m3", "e1"), w("t3", "e1")])).toBe(1);
  expect(needsYou([w("m1"), w("r2"), w("t1"), w("a1"), w("b2")])).toBe(0);
  expect(needsYou([w("e1", "main", "r1", "review|3/3", "")])).toBe(0);
  expect(needsYou([])).toBe(0);
});

test("a room is the sum of its conversations; the tray the sum of the rooms", () => {
  const counts = needsYouCounts([
    w("umain", "main"),
    w("m2", "main"),
    w("ue1", "e1"),
    w("t1", "e1"),
    w("ue2", "e2", "r2"),
    w("a4", "e3", "r2"),
  ]);
  expect(counts).toEqual({ r1: { main: 1, e1: 1 }, r2: { e2: 1 } });
  expect(roomNeedsYou(counts, "r1")).toBe(2);
  expect(totalNeedsYou(counts)).toBe(3);
  expect(totalNeedsYou(counts, ["r2"])).toBe(1);
});

test("what the app hid a moment ago comes off the server's counts", () => {
  const before = [w("ue1", "e1"), w("t1", "e1"), w("umain", "main")];
  const counts = { r1: { e1: 1, main: 1 } };
  expect(withoutHidden(counts, before, before)).toBe(counts);
  expect(withoutHidden(counts, before, [w("t1", "e1"), w("umain")])).toEqual({
    r1: { main: 1 },
  });
});

function d1(db: Database) {
  return {
    prepare: (query: string) => ({
      bind: (...params: (string | number | null)[]) => ({
        all: async () => ({ results: db.query(query).all(...params) }),
      }),
    }),
  } as unknown as D1Database;
}

test("the server's SQL counts like needsYou, with no cap; tray = Σ rooms = Σ conversations; archived is out", async () => {
  const db = new Database(":memory:");
  db.exec(`CREATE TABLE waits (book_id TEXT, ref TEXT, email TEXT, thread TEXT, topic TEXT, author TEXT, text TEXT, ts INTEGER, about TEXT, via TEXT, last_id INTEGER);
    CREATE TABLE members (book_id TEXT, email TEXT, archived_at INTEGER);
    CREATE TABLE books (id TEXT, title TEXT, archived_at INTEGER, archived_by TEXT);`);
  const me = "voce@example.com",
    now = Date.now();
  const add = (wait: NeedsYouWait, email = me) =>
    db
      .query(
        `INSERT INTO waits (book_id, ref, email, thread, author, text, ts) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        wait.book_id,
        wait.ref,
        email,
        wait.thread,
        wait.author,
        wait.text,
        now,
      );
  const room = (id: string, archived: number | null = null) => {
    db.query(`INSERT INTO books (id, title) VALUES (?, ?)`).run(id, id);
    db.query(`INSERT INTO members VALUES (?, ?, ?)`).run(id, me, archived);
  };
  const listed: NeedsYouWait[] = [];
  for (let i = 0; i < 70; i++) {
    room(`k${i}`);
    const wait = w("umain", "main", `k${i}`);
    add(wait);
    listed.push(wait);
  }
  room("r1");
  for (const wait of [
    w("ue1", "e1"),
    w("m1", "e1"),
    w("r2", "e1"),
    w("e1", "e1", "r1", "review|2/2", ""),
    w("t3", "e1"),
    w("b5", "main"),
    w("umain", "main"),
    w("ue6", "e6"),
  ]) {
    add(wait);
    listed.push(wait);
  }
  add(w("umain", "main"), "other@example.com");
  room("gone", now); // archived
  add(w("umain", "main", "gone"));
  add(w("m9", "main", "gone"));
  expect(NEEDS_YOU_SQL).not.toContain("GROUP BY");
  const counts = await waitCountsFor(d1(db), me);
  expect(counts).toEqual(needsYouCounts(listed));
  expect(counts.r1).toEqual({ e1: 1, main: 1, e6: 1 });
  expect(counts.gone).toBeUndefined();
  expect(totalNeedsYou(counts)).toBe(73);
  expect(
    Object.keys(counts).reduce((sum, r) => sum + roomNeedsYou(counts, r), 0),
  ).toBe(73);
  expect(
    Object.values(counts).reduce((sum, t) => sum + Object.keys(t).length, 0),
  ).toBe(73);
});
