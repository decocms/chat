// "Precisa de você" (shared/needsYou.ts): per action, not per item. One reply in a thread answers its m, its r and its
// ready-to-close together, so they count 1; each t, a and b counts 1; a quiet thread of yours never counts. The server's
// SQL (src/rooms.ts NEEDS_YOU_SQL, sent as /api/me `counts`) gives the same numbers as the shared function, with no
// cap: 70 rooms with a wait each still add up to 70.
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

test("m, r and an urgent e count 1 together; each t, a and b counts 1", () => {
  expect(needsYou([w("m1"), w("m2"), w("m3")])).toBe(1);
  expect(
    needsYou([w("m1"), w("r2"), w("e9", "main", "r1", "review|3/3")]),
  ).toBe(1);
  expect(needsYou([w("m1"), w("t1"), w("t2")])).toBe(3);
  expect(needsYou([w("a1"), w("b2"), w("m3")])).toBe(3);
  expect(needsYou([w("t1")])).toBe(1);
  expect(needsYou([])).toBe(0);
});

test("a quiet thread of yours never counts; a stale or ready one does", () => {
  expect(needsYou([w("e1", "main", "r1", "doing|1/3", "")])).toBe(0);
  expect(needsYou([w("e1", "main", "r1", "doing|1/3", "ai")])).toBe(1);
  expect(needsYou([w("e1", "main", "r1", "review|3/3", "")])).toBe(1);
  expect(needsYou([w("x1")])).toBe(0);
});

test("a room is the sum of its threads; the tray the sum of the rooms", () => {
  const counts = needsYouCounts([
    w("m1", "main"),
    w("m2", "main"),
    w("t1", "e1"),
    w("m3", "e1"),
    w("a4", "e2", "r2"),
    w("e5", "e3", "r2", "todo|0/0", ""),
  ]);
  expect(counts).toEqual({ r1: { main: 1, e1: 2 }, r2: { e2: 1 } });
  expect(roomNeedsYou(counts, "r1")).toBe(3);
  expect(totalNeedsYou(counts)).toBe(4);
  expect(totalNeedsYou(counts, ["r2"])).toBe(1);
});

test("what the app hid a moment ago comes off the server's counts", () => {
  const before = [w("m1", "e1"), w("t1", "e1"), w("a1", "main")];
  const counts = { r1: { e1: 2, main: 1 } };
  expect(withoutHidden(counts, before, before)).toBe(counts);
  expect(withoutHidden(counts, before, [w("t1", "e1")])).toEqual({
    r1: { e1: 1 },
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

test("the server's SQL counts like needsYou, over every wait, with no cap", async () => {
  const db = new Database(":memory:");
  db.exec(`CREATE TABLE waits (book_id TEXT, ref TEXT, email TEXT, thread TEXT, topic TEXT, author TEXT, text TEXT, ts INTEGER, about TEXT, via TEXT);
    CREATE TABLE members (book_id TEXT, email TEXT, archived_at INTEGER);
    CREATE TABLE books (id TEXT, title TEXT);`);
  const me = "voce@example.com",
    now = Date.now();
  const add = (wait: NeedsYouWait, ts = now, email = me) =>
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
        ts,
      );
  const room = (id: string, archived: number | null = null) => {
    db.query(`INSERT INTO books VALUES (?, ?)`).run(id, id);
    db.query(`INSERT INTO members VALUES (?, ?, ?)`).run(id, me, archived);
  };
  const listed: NeedsYouWait[] = [];
  for (let i = 0; i < 70; i++) {
    room(`k${i}`);
    const wait = w(`m${i}`, "main", `k${i}`);
    add(wait);
    listed.push(wait);
  }
  room("r1");
  for (const wait of [
    w("m1", "e1"),
    w("r2", "e1"),
    w("e1", "e1", "r1", "review|2/2", ""),
    w("t3", "e1"),
    w("t4", "e1"),
    w("b5", "main"),
    w("e6", "e6", "r1", "doing|0/1", ""),
  ]) {
    add(wait);
    listed.push(wait);
  }
  add(w("a7", "main"), now - 20 * 60e3); // a hook question left behind: out, like waitsFor
  add(w("m8", "main"), now, "other@example.com");
  room("gone", now);
  add(w("m9", "main", "gone"));
  expect(NEEDS_YOU_SQL).toContain("GROUP BY");
  const counts = await waitCountsFor(d1(db), me);
  expect(counts).toEqual(needsYouCounts(listed));
  expect(counts.r1).toEqual({ e1: 3, main: 1 });
  expect(totalNeedsYou(counts)).toBe(74);
});

// A thread's news (u<thread>, shared/threadForYou.ts, Gimenes): 1 per thread, and opening the thread reads it with its
// m and r, so it counts 1 together with them, on the app and on the server.
test("a thread's news (u) counts 1, together with its m and r; the server's SQL agrees", async () => {
  expect(needsYou([w("ue1", "e1")])).toBe(1);
  expect(needsYou([w("ue1", "e1"), w("m3", "e1"), w("r4", "e1")])).toBe(1);
  expect(needsYou([w("ue1", "e1"), w("t3", "e1")])).toBe(2);
  const db = new Database(":memory:");
  db.exec(`CREATE TABLE waits (book_id TEXT, ref TEXT, email TEXT, thread TEXT, topic TEXT, author TEXT, text TEXT, ts INTEGER, about TEXT);
    CREATE TABLE members (book_id TEXT, email TEXT, archived_at INTEGER);
    CREATE TABLE books (id TEXT, title TEXT);
    INSERT INTO books VALUES ('r1', 'r1'); INSERT INTO members VALUES ('r1', 'voce@example.com', NULL);`);
  const listed = [
    w("ue1", "e1"),
    w("m3", "e1"),
    w("ue2", "e2"),
    w("ue3", "e3"),
    w("t5", "e3"),
  ];
  for (const wait of listed)
    db.query(
      `INSERT INTO waits (book_id, ref, email, thread, author, text, ts) VALUES (?, ?, 'voce@example.com', ?, ?, ?, ?)`,
    ).run(
      wait.book_id,
      wait.ref,
      wait.thread,
      wait.author,
      wait.text,
      Date.now(),
    );
  const counts = await waitCountsFor(d1(db), "voce@example.com");
  expect(counts).toEqual(needsYouCounts(listed));
  expect(counts).toEqual({ r1: { e1: 1, e2: 1, e3: 2 } });
  // The room's number is the sum of its threads.
  expect(roomNeedsYou(counts, "r1")).toBe(4);
});
