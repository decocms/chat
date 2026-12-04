import { expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { resolvedReads, resolveStatements } from "../src/resolveWaits";
import { ResolveWaitBody } from "../shared/schemas";
import { dismissReviews, reviewWaits } from "../src/reviewWaits";

// Valls, 2/12: "muita mensagem volta pra cá". What a ✓ in the Inbox deletes, run on the real tables.
function db() {
  const d = new Database(":memory:");
  d.run(
    `CREATE TABLE waits (book_id TEXT, ref TEXT, email TEXT, thread TEXT, topic TEXT, author TEXT, text TEXT, ts INTEGER, about TEXT, via TEXT, PRIMARY KEY (book_id, ref, email))`,
  );
  d.run(
    `CREATE TABLE digest_items (email TEXT, book_id TEXT, msg_id INTEGER, thread TEXT, author TEXT, text TEXT, ts INTEGER, PRIMARY KEY (email, book_id, msg_id))`,
  );
  const wait = (ref: string, thread: string, email = "me@x", book = "room") =>
    d.run(
      `INSERT INTO waits (book_id, ref, email, thread, topic, author, text, ts) VALUES (?, ?, ?, ?, '', 'a', 't', 1)`,
      [book, ref, email, thread],
    );
  const held = (id: number, thread: string, email = "me@x") =>
    d.run(
      `INSERT INTO digest_items (email, book_id, msg_id, thread, author, text, ts) VALUES (?, 'room', ?, ?, 'a', 't', 1)`,
      [email, id, thread],
    );
  const run = (
    email: string,
    item: Parameters<typeof resolveStatements>[1],
  ) => {
    for (const st of resolveStatements(email, item)) d.run(st.query, st.binds);
  };
  const left = () => ({
    waits: d
      .query<{ ref: string; email: string }, []>(
        `SELECT ref, email FROM waits ORDER BY ref, email`,
      )
      .all()
      .map((r) => `${r.ref}:${r.email}`),
    held: d
      .query<{ msg_id: number; email: string }, []>(
        `SELECT msg_id, email FROM digest_items ORDER BY msg_id, email`,
      )
      .all()
      .map((r) => `${r.msg_id}:${r.email}`),
  });
  return { wait, held, run, left };
}

test("✓ on a thread's row takes the thread's older asks, answers and held mentions, also the ones the app never loaded", () => {
  const d = db();
  // T1 has more than the app's capped list: m1..m3, an answer r2, held mentions 2 and 4, a newer ask m9.
  for (const ref of ["m1", "m2", "m3", "m9", "r2", "a3", "tk1"])
    d.wait(ref, "T1");
  d.wait("m3", "T1", "other@x");
  d.wait("m0", "T2");
  d.held(2, "T1");
  d.held(4, "T1");
  d.held(9, "T1");
  d.held(2, "T1", "other@x");
  d.run("me@x", { book_id: "room", ref: "m3", thread: "T1" });
  expect(d.left()).toEqual({
    // Newer (m9), your Claude's question (a3), your task (tk1), the other thread and the other person stay.
    waits: ["a3:me@x", "m0:me@x", "m3:other@x", "m9:me@x", "tk1:me@x"],
    held: ["2:other@x", "4:me@x", "9:me@x"],
  });
  // The thread's newest held mention (d<msg>) sweeps the same way.
  d.run("me@x", { book_id: "room", ref: "d9", thread: "T1" });
  expect(d.left()).toEqual({
    waits: ["a3:me@x", "m0:me@x", "m3:other@x", "tk1:me@x"],
    held: ["2:other@x"],
  });
});

test("✓ on one ask also takes its held @mention, which the Inbox hid behind the ask", () => {
  const d = db();
  d.wait("m5", "T1");
  d.wait("m6", "T1");
  d.held(5, "T1");
  d.held(6, "T1");
  d.run("me@x", { book_id: "room", ref: "m5" });
  expect(d.left()).toEqual({ waits: ["m6:me@x"], held: ["6:me@x"] });
  // A task in review or a held mention alone: just that one.
  d.wait("tk1", "T1");
  d.run("me@x", { book_id: "room", ref: "tk1" });
  d.run("me@x", { book_id: "room", ref: "d6" });
  expect(d.left()).toEqual({ waits: ["m6:me@x"], held: [] });
});

test("a task in review you cleared is not written again by the board's next change while it is still in review", () => {
  const review = [
    { task: "k1", owner: "me@x" },
    { task: "k2", owner: "me@x" },
    { task: "k3", owner: "other@x" },
  ];
  let dismissed = dismissReviews(review, [], "me@x", ["k1"]);
  expect(reviewWaits(review, dismissed).rows.map((row) => row.task)).toEqual([
    "k2",
    "k3",
  ]);
  // Marking the room read clears all of yours (null), never another person's.
  dismissed = dismissReviews(review, dismissed, "me@x", null);
  expect(reviewWaits(review, dismissed).rows.map((row) => row.task)).toEqual([
    "k3",
  ]);
  // k1 left review (approved, sent back): its ✓ is forgotten, so its next round of review waits on you again.
  const later = reviewWaits(review.slice(1), dismissed);
  expect(later.dismissed).toEqual(["k2|me@x"]);
  expect(
    reviewWaits(review, later.dismissed).rows.map((row) => row.task),
  ).toEqual(["k1", "k3"]);
});

test("what is unread for you (u) is the room's to read: a ✓ reads that conversation there, no D1 delete here", () => {
  const d = db();
  d.wait("m3", "T1");
  d.wait("uT1", "T1");
  d.wait("uT2", "T2");
  d.run("me@x", { book_id: "room", ref: "m3", thread: "T1" });
  d.run("me@x", { book_id: "room", ref: "uT2" });
  // Only the ask went: the u rows leave D1 when the room reads them (Book.readThreadFor).
  expect(d.left().waits).toEqual(["uT1:me@x", "uT2:me@x"]);
  expect(
    resolvedReads([
      { book_id: "room", ref: "m3", thread: "T1" },
      { book_id: "room", ref: "uT2" },
      { book_id: "room", ref: "uT1" },
      { book_id: "room", ref: "t9" },
    ]),
  ).toEqual([
    { book_id: "room", thread: "T1" },
    { book_id: "room", thread: "T2" },
  ]);
  expect(
    ResolveWaitBody.safeParse({ book_id: "room", ref: "uT2" }).success,
  ).toBe(true);
});
