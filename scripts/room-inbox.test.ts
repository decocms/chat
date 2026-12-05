import { expect, test } from "bun:test";
import { get } from "svelte/store";
import type { InboxResult } from "../shared/schemas";
import type { Wait, InboxMention, InboxTask } from "../web/app/types";
import {
  inboxAsks,
  openedFocus,
  pruneResolved,
  roomInboxModel,
  inboxToDo,
} from "../web/features/application/roomInboxModel";
import {
  homeInboxCleared,
  homeInboxLists,
} from "../web/features/application/homeInboxLists";
import { createApplicationCopy } from "../web/features/application/copy";
import { waitText } from "../web/features/waits/model";
import { needsYouCounts, totalNeedsYou } from "../shared/needsYou";
const inboxCount = (waits: Parameters<typeof needsYouCounts>[0]) =>
  totalNeedsYou(needsYouCounts(waits));
import { createApplicationInbox } from "../web/features/application/inbox";
import { roomScopeFixture } from "./room-scope-fixtures";
import { deferred, me, settle } from "./home-fixtures";
const wait = (ref: string, ts = 2, book_id = "aaaaaa"): Wait => ({
  book_id,
  room: "Room",
  ref,
  thread: "main",
  topic: null,
  author: "me@test.com",
  author_name: "Me",
  text: ref,
  ts,
});
const mention = (msg_id: number, ts = 3, book_id = "aaaaaa"): InboxMention => ({
  book_id,
  room: "Room",
  msg_id,
  thread: "main",
  author: "other@test.com",
  author_name: "Other",
  text: "Mention " + msg_id,
  ts,
});
const task = (task_id: string, book_id = "aaaaaa"): InboxTask => ({
  book_id,
  room: "Room",
  epic_id: "other",
  epic: "Other",
  task_id,
  title: "Task " + task_id,
  status: "todo",
  due: null,
});
test("room Inbox projects oldest-first asks/Claude/mentions without repeated message cards", () => {
  const data: InboxResult = {
    waits: [wait("m7", 4), wait("a9", 1), wait("tt1")],
    mentions: [mention(7), { ...mention(11, 3), thread: "T9" }],
    tasks: [task("t1"), task("t2")],
  };
  const view = roomInboxModel(data, "aaaaaa", false);
  expect(view.messages.map((row) => [row.kind, row.messageId])).toEqual([
    ["claude", 9],
    ["mention", 11],
    ["ask", 7],
  ]);
  expect(view.oks.map((row) => row.ref)).toEqual(["tt1"]);
  expect(
    view.groups.flatMap((group) => group.tasks.map((row) => row.task_id)),
  ).toEqual(["t2"]);
  expect(view.groups[0].first).toBe(data.tasks[1]);
});
test("one row per thread: its newest message, the count, every wait and mention in it; your Claude's questions apart", () => {
  // Cecilia (thread 1866b58b): three posts of her agent in one DM thread were three rows.
  const inThread = (ref: string, ts: number) => ({
    ...wait(ref, ts),
    thread: "T1",
  });
  const data: InboxResult = {
    waits: [
      inThread("m3", 1),
      inThread("m5", 2),
      inThread("r2", 4),
      inThread("a6", 5),
      inThread("b8", 6),
      wait("m9", 7),
    ],
    mentions: [{ ...mention(4, 3), thread: "T1" }],
    tasks: [],
  };
  const view = roomInboxModel(data, "aaaaaa", false);
  expect(
    view.messages.map((row) => [row.kind, row.thread, row.count, row.text]),
  ).toEqual([
    ["reply", "T1", 4, "r2"],
    ["claude", "T1", 1, "a6"],
    ["claude", "T1", 1, "b8"],
    ["ask", "main", 1, "m9"],
  ]);
  const group = view.messages[0]!;
  expect(group.wait?.ref).toBe("r2");
  expect(group.waits.map((row) => row.ref)).toEqual(["r2", "m5", "m3"]);
  expect(group.mentions.map((row) => row.msg_id)).toEqual([4]);
  expect(group.key).toBe("th:aaaaaa:T1");
  // "Resolve all" takes every ask (m) of every thread, not only each row's newest.
  expect(inboxAsks(view.messages, ["aaaaaa/m9"]).map((row) => row.ref)).toEqual(
    ["m5", "m3"],
  );
  // What you resolved (Undo window) leaves the row and its count.
  const later = roomInboxModel(data, "aaaaaa", false, [
    "aaaaaa/r2",
    "aaaaaa/d4",
  ]);
  expect(later.messages[0]).toMatchObject({
    kind: "ask",
    count: 2,
    text: "m5",
  });
  // The Inbox's number counts only what is unread for you (u, shared/needsYou.ts): asks and questions are not in it.
  expect(inboxCount(data.waits)).toBe(0);
  expect(inboxCount([...data.waits, { ...data.waits[0]!, ref: "uT1" }])).toBe(
    1,
  );
});
test("your open threads: never an ask, the fresher copy from your waits, quiet ones from the Inbox's list", () => {
  const ready = { ...wait("eT1", 5), thread: "T1", text: "review|2/2" };
  const data: InboxResult = {
    waits: [wait("m7", 4), ready],
    mentions: [],
    tasks: [],
    threads: [
      { ...ready, text: "doing|1/2" },
      { ...wait("eT2", 3), thread: "T2", text: "todo|0/3", author: "" },
    ],
  };
  const view = roomInboxModel(data, "aaaaaa", true);
  expect(view.messages.map((row) => row.kind)).toEqual(["ask"]);
  expect(view.threads.map((row) => [row.ref, row.text])).toEqual([
    ["eT1", "review|2/2"],
    ["eT2", "todo|0/3"],
  ]);
  expect(waitText(view.threads[0]!, createApplicationCopy("pt"))).toBe(
    "Pronta pra fechar · 2/2 tarefas",
  );
  expect(
    waitText(
      { ...view.threads[1]!, author: "ai" },
      createApplicationCopy("en"),
    ),
  ).toBe("Stalled for 3 days · 0/3 tasks");
  expect(waitText(wait("m7"), createApplicationCopy("en"))).toBe("m7");
});
test("current/all room filtering and task-wait dedupe retain exact book identities", () => {
  const data: InboxResult = {
    waits: [wait("tt1")],
    mentions: [mention(1), mention(2, 1, "bbbbbb")],
    tasks: [task("t1"), task("t1", "bbbbbb")],
  };
  expect(roomInboxModel(data, "aaaaaa", false).groups).toEqual([]);
  const all = roomInboxModel(data, "aaaaaa", true);
  expect(all.messages.map((row) => row.book)).toEqual(["bbbbbb", "aaaaaa"]);
  expect(
    all.groups.map((group) => [group.bookId, group.tasks[0].task_id]),
  ).toEqual([["bbbbbb", "t1"]]);
});
test("authorized room opening owns its exact scope and terminal removal synchronously clears private rows", async () => {
  const h = await roomScopeFixture(
      { roomId: "aaaaaa" },
      {
        inbox: async () => ({
          waits: [],
          mentions: [mention(7)],
          tasks: [task("t1")],
        }),
      },
    ),
    owner = createApplicationInbox(h.app.services, h.app.timer.clock);
  owner.open();
  await settle();
  const binding = get(owner.state).binding!;
  expect(!!binding.roomScope).toBe(true);
  const row = get(owner.state).data.tasks[0];
  h.app.connectionCallbacks.at(-1)!.onRemoved?.();
  expect(get(owner.state).binding === null).toBe(true);
  expect(get(owner.state).data).toEqual({
    waits: [],
    mentions: [],
    tasks: [],
    threads: [],
  });
  const href = h.app.href();
  owner.openTask(binding, row);
  expect(h.app.href()).toBe(href);
  owner.dispose();
  h.dispose();
});
test("Personal canonical wait updates win over an older pending Inbox HTTP response", async () => {
  const late = deferred<InboxResult>(),
    h = await roomScopeFixture(
      { roomId: "aaaaaa" },
      { inbox: () => late.promise },
    ),
    owner = createApplicationInbox(h.app.services, h.app.timer.clock);
  await settle();
  h.app.canonical(me({ waits: [wait("m7")] }));
  await h.app.services.personal.refresh();
  owner.open();
  await settle();
  expect(get(owner.state).data.waits).toHaveLength(1);
  h.app.canonical(me({ waits: [] }));
  await h.app.services.personal.refresh();
  expect(get(owner.state).data.waits).toEqual([]);
  late.resolve({ waits: [wait("m7")], mentions: [], tasks: [] });
  await settle();
  expect(get(owner.state).data.waits).toEqual([]);
  owner.dispose();
  h.dispose();
});
test("identical canonical refresh retains row identity while unowned clones and old openings cannot navigate", async () => {
  const h = await roomScopeFixture(
      { roomId: "aaaaaa" },
      { inbox: async () => ({ waits: [], mentions: [mention(7)], tasks: [] }) },
    ),
    owner = createApplicationInbox(h.app.services, h.app.timer.clock);
  owner.open();
  await settle();
  const binding = get(owner.state).binding!,
    row = get(owner.state).data.mentions[0];
  await owner.refresh(binding);
  expect(get(owner.state).data.mentions[0] === row).toBe(true);
  const before = h.app.href();
  owner.openMention(binding, { ...row });
  expect(h.app.href()).toBe(before);
  owner.close(binding);
  owner.open();
  await settle();
  owner.openMention(binding, row);
  expect(h.app.href()).toBe(before);
  owner.dispose();
  h.dispose();
});

// Valls, 2/12: the inbox is buggy for them: many messages come back, and too many items from the same thread.
test("Pra você: one row per thread, its tasks in review and the thread ready to close folded in; ✓ clears them all", () => {
  const inT = (ref: string, ts: number, thread = "T1") => ({
    ...wait(ref, ts),
    thread,
  });
  const data: InboxResult = {
    waits: [
      inT("m10", 10),
      inT("m12", 12),
      inT("tk1", 11),
      inT("tk2", 13),
      { ...inT("eT1", 9), text: "review|2/2", author: "" },
      inT("a14", 14),
      inT("m20", 8, "T2"),
    ],
    mentions: [{ ...mention(15, 15), thread: "T1" }],
    tasks: [],
  };
  const lists = homeInboxLists({
    data,
    hidden: [],
    me: me(),
    lang: "pt",
    t: createApplicationCopy("pt"),
  });
  const rows = lists.foryou;
  // T1: two asks, a mention, two tasks in review, the thread: one row. Your Claude's question stays its own. T2 apart.
  expect(rows.map((row) => [row.kind, row.thread, row.count ?? 1])).toEqual([
    ["mention", "T1", 6],
    ["claude", "T1", 1],
    ["ask", "T2", 1],
  ]);
  expect(rows[0]!.key).toBe("th:aaaaaa:T1");
  expect(rows[0]!.folded!.map((row) => row.kind).sort()).toEqual([
    "review",
    "review",
    "thread",
  ]);
  // ✓ on the row: every ask and task in review of the thread, and its held @mention; the thread itself stays (Concluir).
  const cleared = homeInboxCleared([rows[0]!]);
  expect(cleared.waits.map((row) => row.ref).sort()).toEqual([
    "m10",
    "m12",
    "tk1",
    "tk2",
  ]);
  expect(cleared.mentions.map((row) => row.msg_id)).toEqual([15]);
  // The Inbox's number counts only what is unread for you (u, shared/needsYou.ts): tasks, asks and questions are not.
  expect(inboxCount(data.waits)).toBe(0);
});

test("a resolved thread leaves the Inbox's copy with its older messages and held @mentions, not the newer ones", () => {
  const inT = (ref: string, thread = "T1") => ({ ...wait(ref), thread });
  const data: InboxResult = {
    waits: [inT("m3"), inT("r4"), inT("m9"), inT("m2", "T2"), inT("tk1")],
    mentions: [
      { ...mention(5), thread: "T1" },
      { ...mention(6), thread: "T1" },
      { ...mention(8), thread: "T1" },
      { ...mention(1), thread: "T2" },
    ],
    tasks: [],
  };
  const next = pruneResolved(data, [
    { book_id: "aaaaaa", ref: "m6", thread: "T1" },
    { book_id: "aaaaaa", ref: "tk1" },
  ]);
  expect(next.waits.map((row) => row.ref)).toEqual(["m9", "m2"]);
  expect(next.mentions.map((row) => row.msg_id)).toEqual([8, 1]);
  // Without a thread, an ask still takes its own held @mention (the Inbox hid it behind the ask).
  expect(
    pruneResolved(data, [{ book_id: "aaaaaa", ref: "m5" }]).mentions.map(
      (row) => row.msg_id,
    ),
  ).toEqual([6, 8, 1]);
  expect(pruneResolved(data, [])).toBe(data);
});

test("an open item keeps the message it opened on while its thread's row moves to newer ones (França)", () => {
  let anchor = openedFocus(undefined, 10);
  for (const next of [12, 15, undefined]) anchor = openedFocus(anchor, next);
  expect(anchor).toBe(10);
  expect(openedFocus(undefined, undefined)).toBeUndefined();
});

test("Pra fazer: a task in review, your Claude's question, a thread of yours ready or called about; never what is unread", () => {
  expect(inboxToDo({ kind: "review" })).toBe(true);
  expect(inboxToDo({ kind: "claude" })).toBe(true);
  expect(inboxToDo({ kind: "thread", open: { ready: true } })).toBe(true);
  expect(inboxToDo({ kind: "thread", open: { stale: true } })).toBe(true);
  // A quiet open thread of yours stays in "Suas threads"; asks, mentions and tasks are not actions here.
  expect(inboxToDo({ kind: "thread", open: {} })).toBe(false);
  for (const kind of ["ask", "mention", "task"])
    expect(inboxToDo({ kind })).toBe(false);
  // Its number is never the tray's: the tray counts only what is unread for you (u).
  expect(inboxCount([wait("t1"), wait("a2"), wait("b3")])).toBe(0);
});
