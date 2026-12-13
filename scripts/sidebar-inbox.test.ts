// The room sidebar as an inbox (web/features/room-sidebar/inbox.ts).
import { expect, test } from "bun:test";
import type { Epic, Message } from "../shared/room";
import { flagsFor } from "../src/flags";
import {
  forYou,
  dmInbox,
  inboxDiff,
  inboxChips,
  inboxLoading,
  markParts,
  keepForYou,
  nextTask,
  waitKinds,
  withLeaving,
  inboxOrder,
  inboxProgress,
  inboxRows,
  inboxView,
  mentionsMe,
  digitRow,
  inboxCache,
  inboxReveal,
  inboxWindow,
  nestRows,
  INBOX_HIDDEN_ROWS,
  INBOX_ROW_HEIGHT,
} from "../web/features/room-sidebar/inbox";
import { threadParents, threadsAt } from "../web/features/room-sidebar/model";

const ME = "gimenes@deco.cx";
const epic = (id: string, over: Partial<Epic> = {}): Epic =>
  ({ id, title: id, tasks: [], ...over }) as Epic;
let n = 0;
const msg = (
  thread: string,
  author: string,
  text: string,
  over: Partial<Message> = {},
): Message =>
  ({ id: ++n, thread, author, text, ts: n * 1000, ...over }) as Message;
const task = (status: "todo" | "done") => ({
  id: `t${++n}`,
  title: "t",
  done: status === "done",
  status,
  owner: null,
  due: null,
});

test("the inbox is everyone's sidebar: no flag left", () => {
  expect("sidebarInbox" in flagsFor({}, ME)).toBe(false);
});

test("for-you rule", () => {
  const base = {
    done: false,
    wrote: false,
    mentioned: false,
    agentWrote: false,
    need: false,
  };
  expect(forYou(base)).toBe(false);
  for (const key of ["wrote", "mentioned", "agentWrote", "need"] as const)
    expect(forYou({ ...base, [key]: true })).toBe(true);
  expect(forYou({ ...base, wrote: true, need: true, done: true })).toBe(false);
});

test("rows: who wrote, mentions, my agent's reactions, waits, done", () => {
  const room = {
    me: ME,
    handles: { [ME]: "gimenes" },
    unread: ["m"],
    epics: [
      epic("w"),
      epic("m"),
      epic("a"),
      epic("r"),
      epic("x"),
      epic("n"),
      epic("d", { done: true }),
      epic("own"),
    ],
    messages: [
      msg("w", ME, "eu"),
      msg("m", "zip@deco.cx", "@gimenes olha", { kind: "agent" }),
      msg("a", ME, "pronto", { kind: "agent" }),
      msg("r", "zip@deco.cx", "oi", { reactions: { "👍": [`${ME}#agent`] } }),
      msg("x", "zip@deco.cx", "sem nada"),
      msg("d", ME, "fim"),
      msg("own", ME, "@gimenes lembrete", { kind: "agent" }),
    ],
  };
  const rows = inboxRows(room, (id) => id === "n");
  const by = Object.fromEntries(rows.map((r) => [r.epic.id, r]));
  expect(
    by.w!.forYou &&
      by.a!.forYou &&
      by.r!.forYou &&
      by.n!.forYou &&
      by.m!.forYou,
  ).toBe(true);
  expect(by.x!.forYou).toBe(false);
  expect(by.d!.forYou).toBe(false);
  expect(by.m!.mentioned).toBe(true);
  expect(by.own!.mentioned).toBe(false); // my own agent mentioning me is not a mention
  const view = inboxView(rows, "you");
  expect(view.rows[0]!.epic.id).toBe("own"); // the newest message first; needs me does not pin
  expect(view.counts).toEqual({ you: 6, all: 8, done: 1 });
  expect(inboxView(rows, "done").rows.map((r) => r.epic.id)).toEqual(["d"]);
});

test("the message a thread started from counts: a mention or my line there makes it for me (#9477)", () => {
  const asked = msg("main", "zip@deco.cx", "@gimenes olha isso", { id: 9001 });
  const wrote = msg("main", ME, "vamos fazer isso", { id: 9002 });
  const other = msg("main", "zip@deco.cx", "sem nada", { id: 9003 });
  const room = {
    me: ME,
    handles: { [ME]: "gimenes" },
    unread: ["o"],
    epics: [
      epic("o", { from_msg: 9001 }),
      epic("w", { from_msg: 9002 }),
      epic("x", { from_msg: 9003 }),
      epic("d", { from_msg: 9001, done: true }),
    ],
    // The mention's origin is only in `origins` (an older main message the app has not loaded).
    messages: [wrote, other, msg("o", "zip@deco.cx", "resposta")],
    origins: [asked],
  };
  const by = Object.fromEntries(
    inboxRows(room, () => false).map((r) => [r.epic.id, r]),
  );
  expect(by.o!.forYou).toBe(true);
  expect(by.o!.mentioned).toBe(true);
  expect(by.o!.why).toContain("mentioned");
  expect(by.w!.forYou).toBe(true);
  expect(by.w!.why).toEqual(["wrote"]);
  expect(by.x!.forYou).toBe(false);
  expect(by.d!.forYou).toBe(false);
});

test("a mention is who the message's refs name, as the server reads it; text alone only without refs", () => {
  const refs = (emails: string[]) => ({
    people: emails.map((email) => ({ email, start: 0, end: 1 })),
    agents: [],
    unresolved: [],
  });
  const room = {
    me: ME,
    handles: { [ME]: "gimenes" },
    unread: ["a", "b", "c"],
    epics: [epic("a"), epic("b"), epic("c")],
    messages: [
      // A link mention: no @handle in the text, but the refs name me.
      msg("a", "zip@deco.cx", "olha isso [Gimenes](/u/x)", {
        refs: refs([ME]),
      }),
      // @gimenes resolved to someone else (another person with that handle in this room).
      msg("b", "zip@deco.cx", "@gimenes olha", { refs: refs(["g@x.com"]) }),
      msg("c", "zip@deco.cx", "@gimenes olha"), // an older message, no refs
    ],
  };
  const by = Object.fromEntries(
    inboxRows(room, () => false).map((r) => [r.epic.id, r]),
  );
  expect(by.a!.mentioned).toBe(true);
  expect(by.b!.mentioned).toBe(false);
  expect(by.c!.mentioned).toBe(true);
});

test("a thread whose older messages are not loaded is for you from the room open's forYou (Gimenes #9090)", () => {
  const room = {
    me: ME,
    handles: { [ME]: "gimenes" },
    unread: ["m"],
    // Only the newest messages of each thread came: none of them names me.
    forYou: {
      m: ["mentioned" as const],
      w: ["wrote" as const],
      a: ["agent" as const],
    },
    epics: [
      epic("m"),
      epic("w"),
      epic("a"),
      epic("x"),
      epic("d", { done: true }),
    ],
    messages: [
      msg("m", "zip@deco.cx", "seguindo"),
      msg("w", "zip@deco.cx", "seguindo"),
      msg("x", "zip@deco.cx", "seguindo"),
    ],
  };
  const by = Object.fromEntries(
    inboxRows(
      { ...room, forYou: { ...room.forYou, d: ["wrote"] } },
      () => false,
    ).map((r) => [r.epic.id, r]),
  );
  expect([by.m!, by.w!, by.a!].every((r) => r.forYou)).toBe(true);
  expect(by.m!.why).toEqual(["mentioned"]);
  expect(by.m!.mentioned).toBe(true); // unread: the @ shows
  expect(by.w!.why).toEqual(["wrote"]);
  expect(by.a!.why).toEqual(["agent"]);
  expect(by.x!.forYou).toBe(false);
  expect(by.d!.forYou).toBe(false); // done: never for you
});

test("mentions", () => {
  expect(mentionsMe("oi @Gimenes!", ME, "gimenes")).toBe(true);
  expect(mentionsMe("email gimenes@deco.cx", ME)).toBe(false);
  expect(mentionsMe("@gimenesx", ME)).toBe(false);
});

test("sort: the latest interaction first, like a messenger; needs me does not pin", () => {
  const rows = [
    { id: "old", need: false, done: false, at: 1 },
    { id: "new", need: false, done: false, at: 9 },
    { id: "need", need: true, done: false, at: 0 },
  ];
  expect(rows.sort(inboxOrder).map((r) => r.id)).toEqual([
    "new",
    "old",
    "need",
  ]);
});

test("sort: open threads first in their order, then done threads, the latest done first", () => {
  const rows = [
    { id: "doneOld", need: false, done: true, at: 2 },
    { id: "open1", need: false, done: false, at: 3 },
    { id: "doneNew", need: true, done: true, at: 9 },
    { id: "open2", need: false, done: false, at: 1 },
  ];
  expect(rows.sort(inboxOrder).map((r) => r.id)).toEqual([
    "open1",
    "open2",
    "doneNew",
    "doneOld",
  ]);
  // In "Todas": a done thread that spoke last is still under every open one.
  const room = {
    me: ME,
    epics: [
      epic("open", { created: 1 }),
      epic("closed", { created: 2, done: true, last: 50 }),
      epic("fresh", { created: 3 }),
    ],
    messages: [] as Message[],
  };
  expect(
    inboxView(
      inboxRows(room, () => false),
      "all",
    ).rows.map((r) => r.epic.id),
  ).toEqual(["fresh", "open", "closed"]);
});

test("order: a thread goes up on a message from anyone, on the server's newer `last`, and on my send before its echo", () => {
  const base = {
    me: ME,
    epics: [
      epic("a", { created: 1 }),
      epic("b", { created: 2 }),
      epic("c", { created: 3, last: 3 }),
    ],
    messages: [] as Message[],
  };
  const order = (room: typeof base, sending?: Map<string, number>) =>
    inboxView(
      inboxRows(room, () => false, sending),
      "all",
    ).rows.map((r) => r.epic.id);
  // No messages: when each thread was made, newest first.
  expect(order(base)).toEqual(["c", "b", "a"]);
  // An agent writes in a: a goes up.
  const agent = {
    ...base,
    messages: [msg("a", "zip@deco.cx", "pronto", { kind: "agent", ts: 100 })],
  };
  expect(order(agent)).toEqual(["a", "c", "b"]);
  // Someone writes in b, then I write in c.
  const live = {
    ...agent,
    messages: [
      ...agent.messages,
      msg("b", "gui@deco.cx", "oi", { ts: 200 }),
      msg("c", ME, "eu", { ts: 300 }),
    ],
  };
  expect(order(live)).toEqual(["c", "b", "a"]);
  // A stale window (IndexedDB) holds an old message of a, but the server says a spoke last.
  const stale = {
    ...live,
    epics: live.epics.map((e) => (e.id === "a" ? { ...e, last: 400 } : e)),
  };
  expect(order(stale)).toEqual(["a", "c", "b"]);
  // My send in b, not echoed yet, takes b to the top at once.
  expect(order(stale, new Map([["b", 500]]))).toEqual(["b", "a", "c"]);
});

test("progress", () => {
  expect(inboxProgress({ tasks: [] })).toEqual({ done: 0, total: 0, width: 1 });
  expect(
    inboxProgress({
      tasks: [task("done"), task("todo"), task("done")] as Epic["tasks"],
    }),
  ).toEqual({
    done: 2,
    total: 3,
    width: 2 / 3,
  });
});

test("avatar: the thread's creator, stable while others reply", () => {
  const origin = msg("main", "zip@deco.cx", "faz isso", {
    kind: "agent",
    agent_kind: "claude",
  });
  const rows = inboxRows(
    {
      me: ME,
      epics: [
        epic("c", { owner: "zip@deco.cx", from_msg: origin.id }),
        epic("p", { owner: "gui@deco.cx" }),
      ],
      messages: [origin, msg("c", ME, "ok"), msg("p", ME, "oi")],
    },
    () => false,
  );
  expect(rows[0]!.creator).toEqual({ author: "zip@deco.cx", agent: origin });
  expect(rows[1]!.creator).toEqual({ author: "gui@deco.cx", agent: null });
});

test("loading ends: no threads before the first state; a thread whose messages never load (done, not sent) is not pending", () => {
  expect(inboxLoading({ me: ME, epics: [], messages: [] })).toBe(true);
  expect(inboxLoading({ me: ME, epics: [], messages: [], at: 1 })).toBe(false);
  const rows = inboxRows(
    { me: ME, epics: [epic("q")], messages: [], counts: { q: 3 } },
    () => false,
  );
  expect(rows[0]!.unloaded).toBe(3);
  expect("pending" in rows[0]!).toBe(false);
  const done = inboxRows(
    {
      me: ME,
      epics: [epic("d", { done: true, last: 5 })],
      messages: [],
      counts: { d: 2 },
    },
    () => false,
  );
  expect(
    inboxView(done, "done").rows.map((r) => [r.epic.id, r.unloaded, r.at]),
  ).toEqual([["d", 2, 5]]);
  const loaded = inboxRows(
    {
      me: ME,
      epics: [epic("q")],
      messages: [msg("q", ME, "oi")],
      counts: { q: 3 },
    },
    () => false,
  );
  expect(loaded[0]!.unloaded).toBe(0);
});

test("DM rows: who wrote last and one StateBadge input (its waits and count, else its unread)", () => {
  const room = { last_by: ME, last_text: "oi" };
  const none = { count: 0, waits: [] };
  expect(dmInbox(room, ME, "Zip", none, null)).toEqual({
    preview: { text: "oi", who: { kind: "you" } },
    badge: { waits: [], count: 0, unread: null },
    strong: false,
  });
  expect(
    dmInbox(
      { last_by: "zip@deco.cx", last_by_name: "Zip Lopes", last_text: "valeu" },
      ME,
      "Zip",
      none,
      3,
    ),
  ).toEqual({
    preview: { text: "valeu", who: null },
    badge: { waits: [], count: 0, unread: 3 },
    strong: true,
  });
  const waits = [
    { ref: "m9", text: "", author: "" },
    { ref: "t1", text: "", author: "" },
  ];
  expect(dmInbox(room, ME, "Zip", { count: 2, waits }, 2).badge).toEqual({
    waits,
    count: 2,
    unread: 2,
  });
  expect(dmInbox({}, ME, "Zip", none, null).preview).toBeNull();
});

test("motion: diff and leaving rows kept in place", () => {
  expect(inboxDiff(["a", "b", "c"], ["b", "d", "c"])).toEqual({
    entered: ["d"],
    left: ["a"],
  });
  const r = (id: string) => ({ epic: { id } });
  const leaving = new Map([
    ["a", { row: r("a"), index: 0 }],
    ["x", { row: r("x"), index: 9 }],
  ]);
  expect(
    withLeaving([r("b"), r("c")], leaving).map((row) => row.epic.id),
  ).toEqual(["a", "b", "c", "x"]);
});

test("for you is kept while loaded messages change (no flicker on select), until done", () => {
  const kept = new Set<string>();
  const row = (forYou: boolean, done = false) => ({
    epic: { id: "a" },
    forYou,
    done,
  });
  expect(keepForYou([row(true)], kept)[0]!.forYou).toBe(true);
  expect(keepForYou([row(false)], kept)[0]!.forYou).toBe(true); // its messages were dropped by a reload
  expect(keepForYou([row(false, true)], kept)[0]!.forYou).toBe(false);
  expect(keepForYou([row(false)], kept)[0]!.forYou).toBe(false);
});

test("tooltip facts: wait kinds, next task, reasons", () => {
  expect(
    waitKinds([
      { ref: "m1" },
      { ref: "m2" },
      { ref: "t3" },
      { ref: "e9" },
      { ref: "b4" },
    ]),
  ).toEqual(["question", "review", "thread", "agent"]);
  expect(
    nextTask({
      tasks: [
        task("done"),
        { ...task("todo"), title: "next" },
      ] as Epic["tasks"],
    })?.title,
  ).toBe("next");
  expect(nextTask({ tasks: [task("done")] as Epic["tasks"] })).toBeNull();
  const rows = inboxRows(
    { me: ME, epics: [epic("w")], messages: [msg("w", ME, "oi")] },
    () => true,
  );
  expect(rows[0]!.why).toEqual(["need", "wrote"]);
});

test("DM preview: an agent's line falls back to @agent (no name in /api/me)", () => {
  expect(
    dmInbox(
      { last_by: "zip@deco.cx", last_agent: 1, last_text: "feito" },
      ME,
      "Zip",
      { count: 0, waits: [] },
      null,
    ).preview?.who,
  ).toEqual({ kind: "agent", name: "agent" });
});

test("v7 chips: you and done only with threads, all always; the selection falls back to you, then all", () => {
  expect(inboxChips({ you: 2, all: 5, done: 1 }, "done")).toEqual({
    chips: ["you", "all", "done"],
    selected: "done",
  });
  expect(inboxChips({ you: 2, all: 5, done: 0 }, "done")).toEqual({
    chips: ["you", "all"],
    selected: "you",
  });
  expect(inboxChips({ you: 0, all: 5, done: 1 }, "you")).toEqual({
    chips: ["all", "done"],
    selected: "all",
  });
  expect(inboxChips({ you: 0, all: 0, done: 0 }, "you")).toEqual({
    chips: ["all"],
    selected: "all",
  });
});

test("search marks: words found accent- and case-blind", () => {
  expect(markParts("Migração do Banco", "migracao banco")).toEqual([
    { text: "Migração", hit: true },
    { text: " do ", hit: false },
    { text: "Banco", hit: true },
  ]);
  expect(markParts("abc", "x")).toEqual([{ text: "abc", hit: false }]);
});

test("DM preview: the agent's room name from /api/me (last_agent_name), agent only without it", () => {
  expect(
    dmInbox(
      {
        last_by: "zip@deco.cx",
        last_agent: 1,
        last_agent_name: "bugmachine",
        last_text: "feito",
      },
      ME,
      "Zip",
      { count: 0, waits: [] },
      null,
    ).preview,
  ).toEqual({
    text: "feito",
    who: { kind: "agent", name: "bugmachine" },
  });
  expect(
    dmInbox(
      { last_by: "zip@deco.cx", last_text: "oi" },
      ME,
      "Zip",
      { count: 0, waits: [] },
      null,
    ).preview?.who,
  ).toBeNull();
});

test("digitRow: ⌘1..⌘8 and ⌃1..⌃8 on a Mac, Ctrl+1..8 elsewhere, by the physical key; nothing else", () => {
  const key = (code: string, mods: Partial<KeyboardEvent> = {}) => ({
    code,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    ...mods,
  });
  expect(digitRow(key("Digit1", { metaKey: true }), true)).toBe(0);
  expect(digitRow(key("Digit8", { metaKey: true }), true)).toBe(7);
  // A browser tab keeps ⌘ digits for its tabs: ⌃ digit is the second binding on a Mac.
  expect(digitRow(key("Digit3", { ctrlKey: true }), true)).toBe(2);
  expect(digitRow(key("Digit3", { ctrlKey: true }), false)).toBe(2);
  // ⌘9 is the browser's last tab, ⌘0 its zoom: not ours.
  expect(digitRow(key("Digit9", { metaKey: true }), true)).toBeNull();
  expect(digitRow(key("Digit0", { metaKey: true }), true)).toBeNull();
  expect(digitRow(key("Numpad1", { metaKey: true }), true)).toBeNull();
  // No modifier types the digit; Shift and Alt belong to other shortcuts (⌘⇧9 quotes in the composer).
  expect(digitRow(key("Digit1"), true)).toBeNull();
  expect(digitRow(key("Digit1"), false)).toBeNull();
  expect(
    digitRow(key("Digit9", { metaKey: true, shiftKey: true }), true),
  ).toBeNull();
  expect(
    digitRow(key("Digit1", { metaKey: true, shiftKey: true }), true),
  ).toBeNull();
  expect(
    digitRow(key("Digit1", { metaKey: true, altKey: true }), true),
  ).toBeNull();
  expect(
    digitRow(key("Digit1", { metaKey: true, ctrlKey: true }), true),
  ).toBeNull();
  // The Windows key is not a shortcut key outside a Mac.
  expect(digitRow(key("Digit1", { metaKey: true }), false)).toBeNull();
});

test("window: only the visible rows and the overscan are drawn; the rest is padding", () => {
  // 600 rows of 68px, 800px visible from 6800px (row 100).
  const at = inboxWindow({
    count: 600,
    rowHeight: 68,
    offset: 6800,
    viewport: 800,
  });
  expect(at.first).toBe(92);
  expect(at.last).toBe(100 + Math.ceil(800 / 68) + 8);
  expect(at.before).toBe(92 * 68);
  expect(at.after).toBe((600 - at.last) * 68);
  expect(at.last - at.first).toBeLessThan(40);
  // The top: no negative first; the end: no last past the count.
  expect(
    inboxWindow({ count: 600, rowHeight: 68, offset: 0, viewport: 800 }).first,
  ).toBe(0);
  const end = inboxWindow({
    count: 600,
    rowHeight: 68,
    offset: 600 * 68 - 800,
    viewport: 800,
  });
  expect(end.last).toBe(600);
  expect(end.after).toBe(0);
  // Fewer rows than the screen: all of them.
  expect(
    inboxWindow({ count: 5, rowHeight: 68, offset: 0, viewport: 800 }),
  ).toEqual({
    first: 0,
    last: 5,
    before: 0,
    after: 0,
  });
  // Nothing visible (a closed drawer, no layout): the first rows; a 0 height falls back to the default.
  const hidden = inboxWindow({
    count: 600,
    rowHeight: 0,
    offset: 0,
    viewport: 0,
  });
  expect(hidden).toEqual({
    first: 0,
    last: INBOX_HIDDEN_ROWS,
    before: 0,
    after: (600 - INBOX_HIDDEN_ROWS) * INBOX_ROW_HEIGHT,
  });
  // A row the list keeps (focus, open menu) stays drawn when near, not when far.
  const near = inboxWindow({
    count: 600,
    rowHeight: 68,
    offset: 6800,
    viewport: 800,
    keep: [60],
  });
  expect(near.first).toBe(60);
  const far = inboxWindow({
    count: 600,
    rowHeight: 68,
    offset: 6800,
    viewport: 800,
    keep: [5, 400, -1],
  });
  expect(far.first).toBe(92);
  expect(far.last).toBe(at.last);
});

test("reveal: a row in view does not scroll; one out of view goes to the middle", () => {
  const v = { rowHeight: 68, viewport: 680 };
  expect(inboxReveal({ ...v, index: 3, offset: 0 })).toBe(0);
  expect(inboxReveal({ ...v, index: 9, offset: 0 })).toBe(0);
  expect(inboxReveal({ ...v, index: 500, offset: 0 })).toBe(500 * 68 - 306);
  expect(inboxReveal({ ...v, index: 2, offset: 1000 })).toBe(
    2 * 68 - 306 - 1000,
  );
  expect(inboxReveal({ ...v, index: -1, offset: 0 })).toBe(0);
  expect(inboxReveal({ ...v, index: 500, offset: 0, viewport: 0 })).toBe(0);
});

test("incremental rows: a room update rebuilds only the threads whose inputs changed", () => {
  const epics = Array.from({ length: 50 }, (_, i) =>
    epic(`e${i}`, { created: i }),
  );
  const messages = epics.map((e) => msg(e.id, "ana@deco.cx", `hi ${e.id}`));
  const cache = inboxCache();
  const room = { me: ME, epics, messages, unread: ["e1"], receipts: [] };
  const never = () => false;
  /** The rows after `next`, against the rows of `room` just before: only `changed` are new objects. */
  const only = (
    changed: string[],
    next: Parameters<typeof inboxRows>[0],
    waiting: (id: string) => boolean = never,
    sending?: ReadonlyMap<string, number>,
  ) => {
    const before = inboxRows(room, never, undefined, cache);
    const after = inboxRows(next, waiting, sending, cache);
    after.forEach((row, index) =>
      expect([row.epic.id, row === before[index]]).toEqual([
        row.epic.id,
        !changed.includes(row.epic.id),
      ]),
    );
  };
  // A new room object with the same parts: every row is the same object.
  only([], { ...room });
  // A new message in e7; a deleted message in e8.
  only(["e7"], {
    ...room,
    messages: [...messages, msg("e7", "ana@deco.cx", "new")],
  });
  only(["e8"], {
    ...room,
    messages: messages.map((m) =>
      m.thread === "e8" ? { ...m, deleted: 1 } : m,
    ) as Message[],
  });
  // A changed epic, unread, wait, send, forYou and count: only that thread each time.
  only(["e3"], {
    ...room,
    epics: epics.map((e) => (e.id === "e3" ? { ...e, title: "x" } : e)),
  });
  only(["e4"], { ...room, unread: ["e1", "e4"] });
  only(["e5"], room, (id) => id === "e5");
  only(["e6"], room, never, new Map([["e6", 99]]));
  only(["e9"], { ...room, forYou: { e9: ["wrote"] } } as never);
  only(["e10"], { ...room, counts: { e10: 3 } });
  // A new read line changes only the unread threads.
  only(["e1"], { ...room, receipts: [{ email: ME, read: 5 }] as never });
  // A removed thread leaves the cache.
  inboxRows({ ...room, epics: epics.slice(1) }, never, undefined, cache);
  expect(cache.has("e0")).toBe(false);
  expect(cache.size).toBe(49);
  // keepForYou keeps one copy per row, so a kept row stays the same object too.
  const rows = inboxRows(room, never);
  const kept = new Set(["e2"]);
  const a = keepForYou(rows, kept),
    b = keepForYou(rows, kept);
  expect(a[2]!.forYou).toBe(true);
  expect(a[2]).toBe(b[2]!);
});

test("incremental rows: the same result as a full rebuild", () => {
  const epics = Array.from({ length: 20 }, (_, i) =>
    epic(`f${i}`, { created: i }),
  );
  const messages = epics.flatMap((e, i) => [
    msg(e.id, i % 2 ? ME : "ana@deco.cx", `@gimenes look ${i}`),
    msg(e.id, "ai", "ok", { kind: "agent" }),
  ]);
  const room = { me: ME, epics, messages, unread: ["f1", "f2"], receipts: [] };
  const cache = inboxCache();
  inboxRows(room, () => false, undefined, cache);
  const more = {
    ...room,
    messages: [...messages, msg("f3", "bob@deco.cx", "late")],
    unread: ["f1", "f3"],
  };
  expect(inboxRows(more, (id) => id === "f4", undefined, cache)).toEqual(
    inboxRows(more, (id) => id === "f4"),
  );
});

test("the thread a thread was born in: its parent, its request's thread, or the first thread of its message", () => {
  const parents = threadParents([
    epic("top", { from_msg: 1, owner: ME, created: 1 }),
    epic("child", { from_msg: 10, parent: "top" }),
    epic("sibling", { from_msg: 2, asked: { msg: 11, thread: "top" } }),
    epic("deep", {
      from_msg: 12,
      parent: "top",
      asked: { msg: 13, thread: "child" },
    }),
    // Listed first but made later: the message's own thread is the older one.
    epic("late", { from_msg: 3, created: 9 }),
    epic("own", { from_msg: 3, owner: ME, created: 5 }),
    // Backlog threads of one message, with no thread of its own: side by side.
    epic("b1", { from_msg: 4, owner: null, created: 1 }),
    epic("b2", { from_msg: 4, owner: null, created: 2 }),
  ]);
  expect(Object.fromEntries(parents)).toEqual({
    child: "top",
    sibling: "top",
    deep: "top",
    late: "own",
  });
});

test("rows born in another thread go right under it, one level in", () => {
  const row = (id: string, done = false) => ({ epic: { id }, done });
  const nest = (
    rows: ReturnType<typeof row>[],
    parents: [string, string][],
  ) => {
    const out = nestRows(rows, new Map(parents));
    return out.rows.map(
      ({ epic }) => (out.inside.has(epic.id) ? "> " : "") + epic.id,
    );
  };
  // The group stands where its newest row stood; the third level has the same indent.
  expect(
    nest(
      [row("c2"), row("x"), row("p"), row("c1"), row("g")],
      [
        ["c1", "p"],
        ["c2", "p"],
        ["g", "c1"],
      ],
    ),
  ).toEqual(["p", "> c2", "> c1", "> g", "x"]);
  // A parent out of the list: a plain row. One more level up that is in the list still holds it.
  expect(nest([row("c"), row("x")], [["c", "gone"]])).toEqual(["c", "x"]);
  expect(
    nest(
      [row("g"), row("p")],
      [
        ["g", "gone"],
        ["gone", "p"],
      ],
    ),
  ).toEqual(["p", "> g"]);
  // Open and done stay apart, and a loop in the data ends.
  expect(nest([row("c"), row("p", true)], [["c", "p"]])).toEqual(["c", "p"]);
  expect(
    nest(
      [row("a"), row("b")],
      [
        ["a", "b"],
        ["b", "a"],
      ],
    ),
  ).toHaveLength(2);
});

test("a message shows the threads asked inside the one it started, when they stand beside it (Gui #11941)", () => {
  // The real shape: 46 started "a"; "b" and "c" start from lines 54 and 56 in the parent, and their requests were
  // written in "a" (55 and 57 are the lines that the move of each request left there).
  const epics = [
    epic("list", { from_msg: 44 }),
    epic("a", { from_msg: 46, parent: "list" }),
    epic("b", {
      from_msg: 54,
      parent: "list",
      asked: { msg: 55, thread: "a" },
    }),
    epic("c", {
      from_msg: 56,
      parent: "list",
      asked: { msg: 57, thread: "a" },
    }),
  ];
  const at = (id: number) => threadsAt(epics, id).map((e) => e.id);
  expect(at(46)).toEqual(["a", "b", "c"]);
  expect(at(54)).toEqual(["b"]);
  // The request itself, now the first message of "b": never a card of its own thread.
  expect(at(48)).toEqual([]);
  // The message that started the parent does not take them.
  expect(at(44)).toEqual(["list"]);
  expect(Object.fromEntries(threadParents(epics))).toEqual({
    a: "list",
    b: "list",
    c: "list",
  });
});
