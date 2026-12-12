// The Inbox's list (web/features/application/threadInbox.ts): the threads that are for you across rooms, in the room
// sidebar's order (the latest first; open threads only), with the room's red number from /api/me.
import { expect, test } from "bun:test";
import {
  conversationRows,
  inboxListRows,
  mentionedRooms,
  threadInboxRows,
  threadInboxUnread,
} from "../web/features/application/threadInbox";
import { me, room } from "./home-fixtures";
import type { InboxThread } from "../shared/schemas";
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
  // "Você" keeps its own row in the DM column: not in the list.
  expect(talks.map((row) => [row.key, row.title, row.ts])).toEqual([
    ["dm000000000000000000bb/main", "ana@test", 300],
    ["dm000000000000000000cc/main", "bia@test", 120],
    ["dm000000000000000000dd/main", "caio@test", 50],
  ]);
  // The DM's last line is its preview (a DM's other person is implied).
  expect(talks[0]!.preview).toEqual({ text: "oi", who: null });
  const threads = threadInboxRows(
    [thread({ thread: "e1", ts: 200 }), thread({ thread: "e2", ts: 100 })],
    account,
  );
  const keys = (complete: boolean) =>
    inboxListRows(threads, talks, complete).map((row) => row.key);
  // More threads to load: down to the oldest thread loaded (100); Caio (50) waits.
  expect(keys(false)).toEqual([
    "dm000000000000000000bb/main",
    "aaaaaa/e1",
    "dm000000000000000000cc/main",
    "aaaaaa/e2",
  ]);
  // The threads are whole: every conversation, in its place.
  expect(keys(true)).toEqual([
    "dm000000000000000000bb/main",
    "aaaaaa/e1",
    "dm000000000000000000cc/main",
    "aaaaaa/e2",
    "dm000000000000000000dd/main",
  ]);
  // Before the first page: nothing yet (it would jump when the threads come).
  expect(inboxListRows([], talks, false)).toEqual([]);
});
