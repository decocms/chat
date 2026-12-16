// The Inbox's list (web/features/application/threadInbox.ts): the threads that are for you across rooms, in the room
// sidebar's order (the latest first; open threads only), with the room's red number from /api/me.
import { expect, test } from "bun:test";
import {
  inboxAsk,
  inboxSections,
  inboxTarget,
  mentionedRooms,
  threadInboxRows,
  threadInboxUnread,
} from "../web/features/application/threadInbox";
import type { InboxThread } from "../shared/schemas";
import { get, writable } from "svelte/store";
import {
  createPinnedThreads,
  PINNED_FRESH_MS,
} from "../web/features/application/pinnedThreads";
import { HomeFailure } from "../web/features/home/api";
import { inboxNeedsYou } from "../web/features/waits/model";
import {
  notice,
  noticeDate,
  noticeDay,
  noticeSky,
} from "../web/features/application/notice";
import { createApplicationCopy } from "../web/features/application/copy";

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

test("Pamela's notice: the day, how many threads are unread for you, and their titles as links (at most three)", () => {
  const pt = createApplicationCopy("pt"),
    en = createApplicationCopy("en");
  const saturday = new Date(2026, 11, 12, 10);
  expect(noticeDay(saturday, "pt-BR")).toBe("Sábado");
  expect(noticeDate(saturday, "pt-BR")).toBe("Sábado, 12 de dezembro");
  expect(noticeDate(saturday, "en-US")).toBe("Saturday, December 12");
  expect(noticeSky(10)).toBe("sun");
  expect(noticeSky(22)).toBe("moon-01");
  const me = {
    waits: ["e1", "e2", "e3", "e4"].map((id) => u("aaaaaa", id)),
    counts: { aaaaaa: { e1: 1, e2: 1, e3: 1, e4: 1 } },
  };
  const rows = threadInboxRows(
    [
      thread({ thread: "e1", title: "A", ts: 9 }),
      thread({ thread: "e2", title: "B", ts: 8 }),
      thread({ thread: "e5", title: "Lida", ts: 7 }),
      thread({ thread: "e3", title: "C", ts: 6 }),
      thread({ thread: "e4", title: "D", ts: 5 }),
    ],
    me,
  );
  const text = (parts: { text: string }[]) =>
    parts.map((part) => part.text).join("");
  const four = notice(rows, "Sábado", pt);
  expect(four.unread).toBe(4);
  expect(four.title).toBe("Sábado com 4 novidades");
  expect(text(four.sentence)).toBe(
    "4 threads têm mensagem nova: A, B, C e mais 1.",
  );
  expect(
    four.sentence.filter((part) => part.key).map((part) => part.key),
  ).toEqual(["aaaaaa/e1", "aaaaaa/e2", "aaaaaa/e3"]);
  const two = notice(rows.slice(0, 2), "Saturday", en);
  expect(two.title).toBe("2 new things this Saturday");
  expect(text(two.sentence)).toBe("2 threads have new messages: A and B.");
  const one = notice(rows.slice(0, 1), "Sábado", pt);
  expect(one.title).toBe("Sábado com uma novidade");
  expect(text(one.sentence)).toBe("Uma thread tem mensagem nova: A.");
  // Nothing unread: no thread named, and the title says so.
  const quiet = notice(rows.slice(2, 3), "Sábado", pt);
  expect(quiet.unread).toBe(0);
  expect(quiet.title).toBe("Sábado sem novidades");
  expect(quiet.sentence.some((part) => part.key)).toBe(false);
  expect(text(notice([], "Sábado", pt).sentence)).toBe(
    "Quando alguém falar com você numa thread, ela aparece no Inbox.",
  );
});

test("an alert's activity sorts its thread first at once, with its time; a read without it cannot move it down", () => {
  const threads = [
    thread({ thread: "e1", ts: 300 }),
    thread({ thread: "e2", ts: 200 }),
    thread({ thread: "e3", ts: 100 }),
  ];
  const rows = threadInboxRows(threads, { waits: [] }, { "aaaaaa/e3": 400 });
  expect(rows.map((r) => r.key)).toEqual([
    "aaaaaa/e3",
    "aaaaaa/e1",
    "aaaaaa/e2",
  ]);
  expect(rows[0]!.item.ts).toBe(400);
  // The rows that the alert did not touch keep their objects (the list redraws only the moved row).
  expect(rows[1]!.item).toBe(threads[0]!);
  // The Inbox's next read has the line (its own, slightly older time): the order stays.
  const read = threadInboxRows(
    [thread({ thread: "e3", ts: 390 }), ...threads.slice(0, 2)],
    { waits: [] },
    { "aaaaaa/e3": 400 },
  );
  expect(read.map((r) => r.key)).toEqual([
    "aaaaaa/e3",
    "aaaaaa/e1",
    "aaaaaa/e2",
  ]);
  // A newer line elsewhere is newer than the guess: the server wins.
  expect(
    threadInboxRows(
      [thread({ thread: "e1", ts: 500 }), ...threads.slice(1)],
      { waits: [] },
      { "aaaaaa/e3": 400 },
    ).map((r) => r.key),
  ).toEqual(["aaaaaa/e1", "aaaaaa/e3", "aaaaaa/e2"]);
});

test("your reply in a thread sorts that thread first (personal.ts sent); a message in the room's main chat or in another room moves no thread", () => {
  const threads = [
    thread({ thread: "e1", ts: 300 }),
    thread({ thread: "e2", ts: 200 }),
    thread({ thread: "e3", ts: 100 }),
  ];
  const keys = (activity: Record<string, number>) =>
    threadInboxRows(threads, { waits: [] }, activity).map((r) => r.key);
  // The reply: the same key an alert gives, so the thread goes first, with no red number of its own.
  const replied = threadInboxRows(threads, { waits: [] }, { "aaaaaa/e3": 400 });
  expect(replied.map((r) => r.key)).toEqual([
    "aaaaaa/e3",
    "aaaaaa/e1",
    "aaaaaa/e2",
  ]);
  expect(replied[0]!.strong).toBe(false);
  expect(replied[0]!.badge).toEqual({ waits: [], count: 0 });
  // The room's main chat, or a thread of another room: the Inbox keeps the server's order.
  expect(keys({ "aaaaaa/main": 400, "bbbbbb/e3": 500 })).toEqual([
    "aaaaaa/e1",
    "aaaaaa/e2",
    "aaaaaa/e3",
  ]);
});

/** A wait of /api/me (test data). */
const wait = (
  ref: string,
  thread: string,
  over: Partial<ReturnType<typeof u>> = {},
) => ({ ...u("aaaaaa", thread), ref, ...over });

test("what waits on you is its own part, on top: an ask, your agent's question, a review, a thread ready to close; unread or mentioned only is not", () => {
  const me = {
    waits: [
      u("aaaaaa", "e1"),
      wait("m41", "e1", {
        author: "bia@test",
        author_name: "Bia",
        text: "@Ana pode revisar o contrato até amanhã?",
        ts: 5,
      }),
      wait("a77", "e2", {
        author: "",
        author_name: null,
        text: "❓ Seu Claude pergunta: posso apagar a branch antiga?",
        ts: 2,
      }),
      wait("tk1", "e3", { ts: 9 }),
      wait("ee4", "e4", { ref: "ee4", author: "", text: "review|3/3", ts: 1 }),
      // An open thread of yours that is not ready nor stale asks nothing.
      wait("ee5", "e5", { ref: "ee5", author: "", text: "doing|1/3", ts: 1 }),
      u("aaaaaa", "e6"),
    ],
    counts: { aaaaaa: { e1: 1, e6: 1 } },
  };
  const rows = threadInboxRows(
    ["e1", "e2", "e3", "e4", "e5", "e6"].map((id, i) =>
      thread({ thread: id, ts: 10 - i, why: ["mentioned"] }),
    ),
    me,
  );
  const by = Object.fromEntries(rows.map((r) => [r.item.thread, r.ask]));
  expect(by.e1).toMatchObject({
    kind: "ask",
    priority: "medium",
    from: { email: "bia@test", name: "Bia" },
    text: "pode revisar o contrato até amanhã?",
    messageId: 41,
    more: 0,
  });
  // Your agent's question: high, its opener left out (the reason says it), the message to open.
  expect(by.e2).toMatchObject({
    kind: "question",
    priority: "high",
    text: "posso apagar a branch antiga?",
    messageId: 77,
  });
  expect(by.e3).toMatchObject({ kind: "review", messageId: undefined });
  expect(by.e4).toMatchObject({ kind: "close", priority: "low", text: "" });
  expect(by.e5).toBe(null);
  // Unread and mentioned, nothing asked: you only follow it.
  expect(by.e6).toBe(null);
  const { waiting, following } = inboxSections(rows);
  // The most urgent first, then the list's order (newest first).
  expect(waiting.map((r) => r.item.thread)).toEqual(["e2", "e1", "e3", "e4"]);
  expect(following.map((r) => r.item.thread)).toEqual(["e5", "e6"]);
});

test("a weekly report by a colleague's agent that says something waits on 'você' is not an ask of yours: its 'você' is the agent's own human", () => {
  // The room's waits reader (src/book.ts findWaits) reads an agent's "você" as its own human, so no m wait is
  // written for you: only the u wait of an unread line. The row is in "Só acompanhando".
  const rows = threadInboxRows(
    [
      thread({
        thread: "e1",
        why: ["wrote"],
        last: {
          id: 2340,
          author: "ana@test",
          author_name: "Ana",
          kind: "agent",
          name: "Claude",
          via: "claude",
          text: "O mais importante esperando você: fechar a revisão do plano.",
        },
      }),
    ],
    { waits: [u("aaaaaa", "e1")], counts: { aaaaaa: { e1: 1 } } },
  );
  expect(rows[0]!.ask).toBe(null);
  expect(rows[0]!.strong).toBe(true);
  expect(inboxSections(rows).waiting).toEqual([]);
});

test("an ask whose thread is not in the list yet is a row of its own, from its wait; never a room's main, a done thread or the smart Inbox", () => {
  const me = {
    waits: [
      wait("m9", "e7", {
        topic: "Contrato",
        room: "Jurídico",
        author: "bia@test",
        author_name: "Bia",
        text: "Viktor, aprova a cláusula 3?",
        ts: 50,
      }),
      wait("m10", "main", { text: "e aí, alguém?" }),
      wait("m11", "e8"),
      { ...wait("m12", "e1"), book_id: "si0123456789abcdef0123" },
    ],
  };
  const rows = threadInboxRows(
    [thread({ thread: "e8", done: true, status: "done" })],
    me,
  );
  expect(rows.map((r) => r.key)).toEqual(["aaaaaa/e7"]);
  expect(rows[0]!.item).toMatchObject({
    title: "Contrato",
    room: "Jurídico",
    why: ["need"],
    last: { id: 9, author: "bia@test", text: "Viktor, aprova a cláusula 3?" },
  });
  expect(rows[0]!.ask).toMatchObject({ kind: "ask", messageId: 9 });
  // Opening it goes to the message that asks you; a row with no message to open, to its thread.
  expect(inboxTarget(rows[0]!)).toEqual({
    roomId: "aaaaaa",
    thread: "e7",
    messageId: 9,
  });
  expect(inboxTarget({ item: thread({ thread: "e1" }), ask: null })).toEqual({
    roomId: "aaaaaa",
    thread: "e1",
  });
});

test("several asks in one thread: the most urgent leads, the rest are counted", () => {
  const ask = inboxAsk([
    wait("m1", "e1", { ts: 9 }),
    wait("b2", "e1", {
      author: "",
      text: "⏸ Seu agent espera você no terminal: rodar a migração?",
      ts: 1,
    }),
    wait("m3", "e1", { ts: 5 }),
  ]);
  expect(ask).toMatchObject({
    kind: "blocked",
    priority: "high",
    text: "rodar a migração?",
    messageId: 2,
    more: 2,
  });
  expect(inboxAsk([u("aaaaaa", "e1")])).toBe(null);
});

test("the pinned rooms' hover lists: one whole-list read (via=pins) per 30 s for all of them; a failure is an error, not an empty list", async () => {
  const personal = writable({ identityRevision: 1 });
  const answers: (() => Promise<{ threads: InboxThread[] }>)[] = [];
  const asked: unknown[][] = [];
  let now = 1000,
    lost = 0;
  const pinned = createPinnedThreads(
    {
      active: () => true,
      personal: {
        state: personal,
        api: {
          inboxThreads: (...args: unknown[]) => {
            asked.push(args);
            return answers.shift()!();
          },
        },
      },
      actions: { sessionLost: () => lost++ },
    } as unknown as Parameters<typeof createPinnedThreads>[0],
    () => now,
  );
  answers.push(async () => ({ threads: [thread({ thread: "e1" })] }));
  for (let i = 0; i < 10; i++) await pinned.read();
  expect(asked).toEqual([[undefined, undefined, "pins"]]);
  expect(get(pinned.state)).toMatchObject({
    phase: "ready",
    threads: [{ thread: "e1" }],
  });
  now += PINNED_FRESH_MS;
  answers.push(() => Promise.reject(new HomeFailure("down", 503)));
  await pinned.read();
  expect(get(pinned.state)).toMatchObject({
    phase: "error",
    threads: [{ thread: "e1" }],
  });
  await pinned.read();
  expect(asked.length).toBe(2);
  answers.push(() => Promise.reject(new HomeFailure("out", 401)));
  await pinned.read(true);
  expect(lost).toBe(1);
  // The star opened the folder: the same read, counted as the folder's.
  now += PINNED_FRESH_MS;
  answers.push(async () => ({ threads: [] }));
  await pinned.read(false, "folder");
  expect(asked.at(-1)).toEqual([undefined, undefined, "folder"]);
});
