// The Inbox's list (web/features/application/threadInbox.ts): the threads that are for you across rooms, in the room
// sidebar's order (the latest first; open threads only), with the room's red number from /api/me.
import { expect, test } from "bun:test";
import {
  mentionedRooms,
  threadInboxRows,
  threadInboxUnread,
} from "../web/features/application/threadInbox";
import { get, writable } from "svelte/store";
import {
  createThreadsHover,
  HOVER_FRESH_MS,
} from "../web/features/application/threadsHover";
import { HomeFailure } from "../web/features/home/api";
import type { InboxThread } from "../shared/schemas";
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

/** The rail cube's hover list (threadsHover.ts) over fake ports. */
function hoverFixture() {
  const personal = writable({ identityRevision: 1 });
  const inbox = writable<{ binding: object | null }>({ binding: null });
  const answers: (() => Promise<{ threads: InboxThread[] }>)[] = [];
  let now = 1000,
    reads = 0,
    lost = 0;
  const hover = createThreadsHover(
    {
      active: () => true,
      personal: {
        state: personal,
        api: {
          inboxThreads: () => {
            reads++;
            return answers.shift()!();
          },
        },
      },
      actions: { sessionLost: () => lost++ },
    } as unknown as Parameters<typeof createThreadsHover>[0],
    { state: inbox } as unknown as Parameters<typeof createThreadsHover>[1],
    () => now,
  );
  return {
    hover,
    personal,
    inbox,
    answers,
    view: () => get(hover.state),
    reads: () => reads,
    lost: () => lost,
    tick: (ms: number) => (now += ms),
  };
}

test("the hover list reads at most once per 30 s, and nothing while the Inbox's own list is open", async () => {
  const h = hoverFixture();
  h.inbox.set({ binding: {} });
  await h.hover.read();
  expect(h.reads()).toBe(0);
  h.inbox.set({ binding: null });
  h.answers.push(async () => ({ threads: [thread({ thread: "e1" })] }));
  await h.hover.read();
  for (let i = 0; i < 20; i++) await h.hover.read();
  expect(h.reads()).toBe(1);
  expect(h.view()).toMatchObject({
    phase: "ready",
    threads: [{ thread: "e1" }],
  });
  h.tick(HOVER_FRESH_MS);
  h.answers.push(async () => ({ threads: [] }));
  await h.hover.read();
  expect(h.reads()).toBe(2);
  expect(h.view()).toEqual({ phase: "ready", threads: [] });
});

test("the hover list: a failed read is an error, not an empty list; it keeps the rows it had and does not retry by itself", async () => {
  const h = hoverFixture();
  h.answers.push(() => Promise.reject(new HomeFailure("down", 503)));
  await h.hover.read();
  expect(h.view()).toEqual({ phase: "error", threads: [] });
  await h.hover.read();
  expect(h.reads()).toBe(1);
  // "Tentar de novo" reads at once.
  h.answers.push(async () => ({ threads: [thread({ thread: "e1" })] }));
  await h.hover.read(true);
  expect(h.view().phase).toBe("ready");
  h.tick(HOVER_FRESH_MS);
  h.answers.push(() => Promise.reject(new HomeFailure("down", 503)));
  await h.hover.read();
  expect(h.view()).toMatchObject({
    phase: "error",
    threads: [{ thread: "e1" }],
  });
  h.tick(HOVER_FRESH_MS);
  h.answers.push(() => Promise.reject(new HomeFailure("out", 401)));
  await h.hover.read();
  expect(h.lost()).toBe(1);
});

test("the hover list never shows another account's threads, nor a late answer of the old one", async () => {
  const h = hoverFixture();
  let answer!: (value: { threads: InboxThread[] }) => void;
  h.answers.push(() => new Promise((resolve) => (answer = resolve)));
  const old = h.hover.read();
  h.personal.set({ identityRevision: 2 });
  h.answers.push(async () => ({ threads: [thread({ thread: "new" })] }));
  await h.hover.read();
  answer({ threads: [thread({ thread: "old" })] });
  await old;
  expect(h.view().threads.map((row) => row.thread)).toEqual(["new"]);
});
