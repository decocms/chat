// The Inbox's list (web/features/application/threadInbox.ts): the threads that are for you across rooms, in the room
// sidebar's order (the latest first; open threads only), with the room's red number from /api/me.
import { expect, test } from "bun:test";
import {
  conversationRows,
  inboxListRows,
  listRequests,
  waitingThreadRows,
  mentionedRooms,
  threadInboxRows,
  threadInboxUnread,
} from "../web/features/application/threadInbox";
import { me, room } from "./home-fixtures";
import type { InboxThread, MeResult } from "../shared/schemas";
import { inboxNeedsYou } from "../web/features/waits/model";

const thread = (
  over: Partial<InboxThread> & Pick<InboxThread, "thread">,
): InboxThread => ({
  book_id: "aaaaaa",
  room: "Produto",
  title: `Thread ${over.thread}`,
  why: ["wrote"],
  creator: "ana@test",
  creator_agent: null,
  last: null,
  ts: 1,
  done: false,
  status: "todo",
  tasks: { done: 0, total: 0 },
  ...over,
});
const u = (book_id: string, thread: string) => ({
  book_id,
  room: "Room",
  ref: `u${thread}`,
  thread,
  topic: null,
  author: "ana@test",
  author_name: "Ana",
  text: "oi",
  ts: 1,
});

test("open threads only, the latest first; one row per thread", () => {
  const rows = threadInboxRows(
    [
      thread({ thread: "e1", ts: 1 }),
      thread({ thread: "e2", ts: 3, done: true, status: "done" }),
      thread({ thread: "e3", ts: 2 }),
      thread({ thread: "e3", ts: 2 }),
      thread({ thread: "e1", book_id: "bbbbbb", ts: 5 }),
    ],
    { waits: [] },
  );
  // The done thread is not in the Inbox (Gimenes: no done section).
  expect(rows.map((r) => r.key)).toEqual([
    "bbbbbb/e1",
    "aaaaaa/e3",
    "aaaaaa/e1",
  ]);
});

test("the red number is the room's: a u wait of that thread (counts first); a done thread is not listed", () => {
  const me = {
    waits: [u("aaaaaa", "e1"), u("aaaaaa", "e2")],
    counts: { aaaaaa: { e1: 1, e2: 1 }, bbbbbb: { e9: 1 } },
  };
  const rows = threadInboxRows(
    [
      thread({ thread: "e1", why: ["mentioned"] }),
      thread({ thread: "e2", done: true, status: "done" }),
      thread({ thread: "e3" }),
      // Past the 60 waits of /api/me: only the uncapped counts know it.
      thread({ thread: "e9", book_id: "bbbbbb", why: ["mentioned"] }),
    ],
    me,
  );
  const by = Object.fromEntries(rows.map((r) => [r.key, r]));
  expect(by["aaaaaa/e1"]!.strong).toBe(true);
  expect(by["aaaaaa/e1"]!.badge).toMatchObject({ count: 1 });
  expect(by["aaaaaa/e2"]).toBeUndefined();
  expect(by["aaaaaa/e3"]!.strong).toBe(false);
  expect(by["bbbbbb/e9"]!.strong).toBe(true);
  expect(threadInboxUnread(rows)).toBe(2);
  expect([...mentionedRooms(rows)].sort()).toEqual(["aaaaaa", "bbbbbb"]);
});

test("progress is tasks done over total, full with no task", () => {
  const [a, b] = threadInboxRows(
    [
      thread({ thread: "e1", ts: 2, tasks: { done: 1, total: 4 } }),
      thread({ thread: "e2", ts: 1 }),
    ],
    null,
  );
  expect(a!.progress).toBe(0.25);
  expect(b!.progress).toBe(1);
});

test("the Inbox number is the list's: every thread unread for you, 1 each; a room's main and a DM are not in it", () => {
  const me = {
    waits: [
      u("aaaaaa", "e1"),
      u("bbbbbb", "e9"),
      u("aaaaaa", "main"),
      u("dmdmdm", "main"),
    ],
    counts: {
      aaaaaa: { e1: 1, main: 1 },
      bbbbbb: { e9: 1 },
      dmdmdm: { main: 1 },
    },
  };
  // The list has a row for every thread that waits on you (the server unions the ones with no row yet).
  const rows = threadInboxRows(
    [
      thread({ thread: "e1" }),
      thread({ thread: "e9", book_id: "bbbbbb", why: ["need"] }),
      thread({ thread: "e2" }),
    ],
    me,
  );
  const badges = rows.reduce((sum, row) => sum + (row.badge?.count ?? 0), 0);
  expect(inboxNeedsYou(me).count).toBe(2);
  expect(badges).toBe(inboxNeedsYou(me).count);
  expect(threadInboxUnread(rows)).toBe(inboxNeedsYou(me).count);
  expect(inboxNeedsYou(me).waits.every((w) => w.thread !== "main")).toBe(true);
});

test("one list (Pamela's v2): threads and conversations newest first; a conversation older than the threads loaded waits for them", () => {
  const account = me({
    dm: "dm000000000000000000aa",
    books: [
      room("dm000000000000000000dd", {
        dm: 1,
        title: "Caio",
        updated_at: 50,
        members: "me@test.com,caio@test",
      }),
      room("dm000000000000000000bb", {
        dm: 1,
        title: "Ana",
        updated_at: 300,
        members: "me@test.com,ana@test",
        last_text: "oi",
        last_by: "ana@test",
      }),
      room("dm000000000000000000cc", {
        dm: 1,
        title: "Bia",
        updated_at: 120,
        members: "me@test.com,bia@test",
      }),
    ],
  });
  const talks = conversationRows(account, {});
  // "Você" (your own DM) is in the list too, pinned on top (Pamela's v2).
  expect(talks.map((row) => [row.key, row.pinned, row.ts])).toEqual([
    ["dm000000000000000000aa/main", true, 0],
    ["dm000000000000000000bb/main", false, 300],
    ["dm000000000000000000cc/main", false, 120],
    ["dm000000000000000000dd/main", false, 50],
  ]);
  expect(talks[1]!.title).toBe("ana@test");
  // The DM's last line is its preview (a DM's other person is implied).
  expect(talks[1]!.preview).toEqual({ text: "oi", who: null });
  const threads = threadInboxRows(
    [thread({ thread: "e1", ts: 200 }), thread({ thread: "e2", ts: 100 })],
    account,
  );
  const keys = (complete: boolean) =>
    inboxListRows(threads, talks, complete).map((row) => row.key);
  // More threads to load: down to the oldest thread loaded (100); Caio (50) waits. "Você" stays on top.
  expect(keys(false)).toEqual([
    "dm000000000000000000aa/main",
    "dm000000000000000000bb/main",
    "aaaaaa/e1",
    "dm000000000000000000cc/main",
    "aaaaaa/e2",
  ]);
  // The threads are whole: every conversation, in its place.
  expect(keys(true)).toEqual([
    "dm000000000000000000aa/main",
    "dm000000000000000000bb/main",
    "aaaaaa/e1",
    "dm000000000000000000cc/main",
    "aaaaaa/e2",
    "dm000000000000000000dd/main",
  ]);
  // Before the first page: only "Você" (the rest would jump when the threads come).
  expect(inboxListRows([], talks, false).map((row) => row.key)).toEqual([
    "dm000000000000000000aa/main",
  ]);
});

const wait = (
  ref: string,
  book_id: string,
  thread: string,
  ts: number,
  over: Partial<MeResult["waits"][number]> = {},
): MeResult["waits"][number] => ({
  book_id,
  room: "Produto",
  ref,
  thread,
  topic: null,
  author: "bia@test",
  author_name: "Bia Lima",
  text: "pode olhar?",
  ts,
  ...over,
});

test("requests first (Pamela's v2): Você pinned, then agent blocked › one-click ok › close › reply, oldest first; then the rest", () => {
  const account = me({
    dm: "dm000000000000000000aa",
    books: [
      room("aaaaaa"),
      room("dm000000000000000000bb", {
        dm: 1,
        title: "Ana",
        updated_at: 900,
        members: "me@test.com,ana@test",
      }),
    ],
    waits: [
      wait("m1", "aaaaaa", "reply", 10),
      wait("t1", "aaaaaa", "ok-new", 50, { author: "" }),
      wait("t2", "aaaaaa", "ok-old", 20, { author: "" }),
      wait("eclose", "aaaaaa", "close", 30, { text: "review|3/3", author: "" }),
      // An open thread of yours that is not ready: no request.
      wait("equiet", "aaaaaa", "quiet", 5, { text: "doing|1/3", author: "" }),
      wait("b9", "aaaaaa", "stuck", 40, { author: "me@test.com" }),
      // Your agent asks in "Você": the pinned row keeps it.
      wait("a7", "dm000000000000000000aa", "main", 60, {
        author: "me@test.com",
      }),
      // A room's main has no row in the list.
      wait("m2", "aaaaaa", "main", 1),
    ],
  });
  const threads = threadInboxRows(
    ["reply", "ok-new", "ok-old", "close", "quiet", "stuck", "plain"].map(
      (id, index) => thread({ thread: id, ts: 100 + index }),
    ),
    account,
  );
  const rows = inboxListRows(threads, conversationRows(account, {}), true);
  expect(
    rows.map((row) => [row.key, row.section, row.request?.verb ?? null]),
  ).toEqual([
    ["dm000000000000000000aa/main", "pinned", "Responder"],
    ["aaaaaa/stuck", "requests", "Responder"],
    ["aaaaaa/ok-old", "requests", "Aprovar"],
    ["aaaaaa/ok-new", "requests", "Aprovar"],
    ["aaaaaa/close", "requests", "Fechar"],
    ["aaaaaa/reply", "requests", "Responder"],
    ["dm000000000000000000bb/main", "rest", null],
    ["aaaaaa/plain", "rest", null],
    ["aaaaaa/quiet", "rest", null],
  ]);
  // The briefing's requests: the list's, the pinned one in its rank (your agent: first, the oldest of them first).
  expect(listRequests(rows).map((row) => row.key)).toEqual([
    "aaaaaa/stuck",
    "dm000000000000000000aa/main",
    "aaaaaa/ok-old",
    "aaaaaa/ok-new",
    "aaaaaa/close",
    "aaaaaa/reply",
  ]);
  // A message for you names its person (first name); a task has no one to name.
  expect(rows.find((row) => row.key === "aaaaaa/reply")?.request?.who).toBe(
    "Bia",
  );
  expect(rows.find((row) => row.key === "aaaaaa/ok-old")?.request?.who).toBe(
    null,
  );
});

test("one row with several waits has one request: the bar's first (b › a › m › t › e)", () => {
  const account = me({
    waits: [
      wait("t1", "aaaaaa", "x", 1, { author: "" }),
      wait("m1", "aaaaaa", "x", 5),
      wait("ex", "aaaaaa", "x", 2, { text: "review|1/1", author: "" }),
    ],
  });
  const [row] = threadInboxRows([thread({ thread: "x" })], account);
  expect(row?.request?.kind).toBe("m");
  expect(row?.request?.verb).toBe("Responder");
});

test("a request whose thread is on a later page has its row from the wait, until its page comes", () => {
  const account = me({
    books: [
      room("aaaaaa"),
      room("dm000000000000000000bb", {
        dm: 1,
        members: "me@test.com,ana@test",
      }),
    ],
    waits: [
      wait("m1", "aaaaaa", "later", 5, { topic: "Pagamentos com Pix" }),
      wait("eready", "aaaaaa", "ready", 6, { text: "review|2/2", author: "" }),
      // Not a request: a red number only.
      wait("uold", "aaaaaa", "old", 1, { author: "" }),
      // A conversation's thread and a room's main: no such row.
      wait("m2", "dm000000000000000000bb", "t9", 7),
      wait("m3", "aaaaaa", "main", 8),
    ],
  });
  const filled = waitingThreadRows([thread({ thread: "ready" })], account);
  expect(
    filled.map((row) => [row.key, row.item.title, row.request?.verb]),
  ).toEqual([["aaaaaa/later", "Pagamentos com Pix", "Responder"]]);
});

test("the cut for conversations comes from the paged threads, not from old ones pulled up by a red number", () => {
  const account = me({
    books: [
      room("aaaaaa"),
      room("dm000000000000000000bb", {
        dm: 1,
        updated_at: 150,
        members: "me@test.com,ana@test",
      }),
      room("dm000000000000000000cc", {
        dm: 1,
        updated_at: 20,
        members: "me@test.com,bia@test",
      }),
    ],
    waits: [{ ...wait("uold", "aaaaaa", "old", 1), ref: "uold" }],
    counts: { aaaaaa: { old: 1 } },
  });
  const threads = threadInboxRows(
    [
      thread({ thread: "new", ts: 200 }),
      thread({ thread: "mid", ts: 100 }),
      thread({ thread: "old", ts: 5 }),
    ],
    account,
  );
  const keys = inboxListRows(threads, conversationRows(account, {}), false)
    .filter((row) => !("pinned" in row && row.pinned))
    .map((row) => row.key);
  // Bia (20) is older than the oldest paged thread (100): she waits, though "old" (5) came up for its number.
  expect(keys).toEqual([
    "aaaaaa/new",
    "dm000000000000000000bb/main",
    "aaaaaa/mid",
    "aaaaaa/old",
  ]);
});
