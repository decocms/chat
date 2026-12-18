// The room sidebar as an inbox (web/features/room-sidebar/inbox.ts).
import { expect, test } from "bun:test";
import type { Epic, Message } from "../shared/room";
import { flagsFor } from "../src/flags";
import {
  forYou,
  dmInbox,
  inboxDiff,
  inboxChips,
  inboxLanding,
  inboxLoading,
  openThreads,
  markParts,
  keepForYou,
  nextTask,
  waitKinds,
  withLeaving,
  inboxProgress,
  inboxTaskCount,
  inboxUnreadOnly,
  inboxRows,
  inboxView,
  scopedForYou,
  scopedForYouPreview,
  mentionsMe,
  digitRow,
  inboxCache,
  inboxReveal,
  inboxWindow,
  INBOX_HIDDEN_ROWS,
  INBOX_ROW_HEIGHT,
} from "../web/features/room-sidebar/inbox";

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
  expect(by.w!.forYou && by.a!.forYou && by.n!.forYou && by.m!.forYou).toBe(
    true,
  );
  expect(by.x!.forYou).toBe(false);
  expect(by.r!.forYou).toBe(false); // my agent only reacted (Gimenes #12773)
  expect(by.d!.forYou).toBe(false);
  expect(by.m!.mentioned).toBe(true);
  expect(by.own!.mentioned).toBe(false); // my own agent mentioning me is not a mention
  const view = inboxView(rows, "you");
  expect(view.rows.slice(0, 2).map((row) => row.epic.id)).toEqual([
    "m", // Unread mention.
    "own", // Most recent read thread.
  ]);
  expect(view.counts).toEqual({ you: 5, all: 8, done: 1 });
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

test("room threads group by unread, then recency within each filter", () => {
  const room = {
    me: ME,
    epics: [
      epic("unreadOpen", { created: 1 }),
      epic("unreadDone", { created: 2, done: true }),
      epic("readOpen", { created: 3 }),
      epic("readDone", { created: 4, done: true }),
    ],
    unread: ["unreadOpen", "unreadDone"],
    messages: [] as Message[],
  };
  const rows = inboxRows(room, (id) => id === "readOpen");
  expect(inboxView(rows, "all").rows.map((r) => r.epic.id)).toEqual([
    "unreadDone",
    "unreadOpen",
    "readDone",
    "readOpen",
  ]);
  expect(inboxView(rows, "done").rows.map((r) => r.epic.id)).toEqual([
    "unreadDone",
    "readDone",
  ]);
});

test("the Não lidas toggle keeps only the unread threads, in the same order", () => {
  const room = {
    me: ME,
    epics: [
      epic("unreadOpen", { created: 1 }),
      epic("unreadDone", { created: 2, done: true }),
      epic("readOpen", { created: 3 }),
      epic("readDone", { created: 4, done: true }),
    ],
    unread: ["unreadOpen", "unreadDone"],
    messages: [] as Message[],
  };
  const rows = inboxView(
    inboxRows(room, () => false),
    "all",
  ).rows;
  expect(inboxUnreadOnly(rows, true).map((r) => r.epic.id)).toEqual([
    "unreadDone",
    "unreadOpen",
  ]);
  // Off: every row, the same array.
  expect(inboxUnreadOnly(rows, false)).toBe(rows);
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
  expect(inboxProgress({ tasks: [] })).toEqual({ done: 0, total: 0 });
  expect(
    inboxProgress({
      tasks: [task("done"), task("todo"), task("done")] as Epic["tasks"],
    }),
  ).toEqual({
    done: 2,
    total: 3,
  });
});

test("a row's task count is the desktop's: none without tasks, green when all are done on an open thread", () => {
  expect(inboxTaskCount({ done: 0, total: 0 }, false)).toBeNull();
  expect(inboxTaskCount({ done: 0, total: 0 }, true)).toBeNull();
  expect(inboxTaskCount({ done: 0, total: 2 }, false)).toEqual({
    text: "0/2",
    complete: false,
  });
  expect(inboxTaskCount({ done: 5, total: 10 }, false)).toEqual({
    text: "5/10",
    complete: false,
  });
  expect(inboxTaskCount({ done: 4, total: 4 }, false)).toEqual({
    text: "4/4",
    complete: true,
  });
  // A done thread keeps its count, muted: nothing is left to mark.
  expect(inboxTaskCount({ done: 4, total: 4 }, true)).toEqual({
    text: "4/4",
    complete: false,
  });
  expect(inboxTaskCount({ done: 1, total: 6 }, true)).toEqual({
    text: "1/6",
    complete: false,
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

test("chips: Pra você, Todas and Done, always and in this order, with or without threads", () => {
  expect(inboxChips()).toEqual(["you", "all", "done"]);
});

test("landing: a room with nothing for you opens on Todas; otherwise on the chip you last picked", () => {
  expect(inboxLanding("you", { you: 0 })).toBe("all");
  expect(inboxLanding("you", { you: 2 })).toBe("you");
  expect(inboxLanding("done", { you: 0 })).toBe("done");
  expect(inboxLanding("all", { you: 3 })).toBe("all");
});

test("open threads: counts the threads not done, and the last 3 distinct people and agents who posted in them", () => {
  const room = {
    me: ME,
    epics: [epic("a"), epic("b"), epic("c"), epic("d", { done: true })],
    messages: [
      msg("a", "ana@deco.cx", "1"),
      msg("b", "bia@deco.cx", "2"),
      msg("a", "ana@deco.cx", "3"),
      msg("c", "caio@deco.cx", "4", { kind: "agent", agent_name: "bot-1" }),
      // A done thread's posts do not count.
      msg("d", "dani@deco.cx", "5"),
      msg("b", "edu@deco.cx", "6", { deleted: 1 } as Partial<Message>),
    ],
  };
  const rows = inboxRows(room, () => false);
  const open = openThreads(rows, room.messages);
  expect(open.count).toBe(3);
  // Newest first; Ana once; the deleted line and the done thread are left out.
  expect(open.faces.map((face) => face.key)).toEqual([
    "agent|caio@deco.cx|bot-1",
    "person|ana@deco.cx",
    "person|bia@deco.cx",
  ]);
  expect(openThreads(rows, room.messages, () => false, 2).faces.length).toBe(2);
  // One open thread, one person.
  const one = { me: ME, epics: [epic("x")], messages: [msg("x", ME, "oi")] };
  expect(
    openThreads(
      inboxRows(one, () => false),
      one.messages,
    ),
  ).toEqual({
    count: 1,
    faces: [{ key: `person|${ME}`, author: ME, kind: "person", message: null }],
  });
  // Every thread done: none open, no face.
  const none = {
    me: ME,
    epics: [epic("y", { done: true })],
    messages: [msg("y", "ana@deco.cx", "fim")],
  };
  expect(
    openThreads(
      inboxRows(none, () => false),
      none.messages,
    ),
  ).toEqual({
    count: 0,
    faces: [],
  });
  // A thread with no loaded message counts with its creator.
  const unloaded = {
    me: ME,
    epics: [epic("z", { owner: "lia@deco.cx" })],
    messages: [],
  };
  expect(
    openThreads(
      inboxRows(unloaded, () => false),
      [],
    ).faces.map((f) => f.key),
  ).toEqual(["person|lia@deco.cx"]);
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

test("a partial room page retains a bounded replica preview and never revives a dismissed row", () => {
  const rows = inboxRows(
    {
      me: ME,
      epics: ["a", "b", "c", "d"].map((id) => epic(id)),
      messages: ["a", "b", "c", "d"].map((id) => msg(id, ME, "Message")),
    },
    () => false,
  );
  const sorted = inboxView(rows, "all").rows;
  const page = {
    ids: new Set(["a"]),
    complete: false,
    previewLimit: 2,
    loading: false,
    paging: false,
    dismissals: new Map([["c", { confirmed: true as const, revision: 7 }]]),
  };
  const preview = scopedForYouPreview(sorted, page);
  expect([...preview]).toEqual(["d", "c"]);
  expect(
    sorted
      .filter((row) => scopedForYou(row, page, preview))
      .map((row) => row.epic.id),
  ).toEqual(["d", "a"]);

  const newest = sorted[0]!;
  const pending = {
    ...page,
    dismissals: new Map([
      [
        newest.epic.id,
        {
          confirmed: false as const,
          seenId: newest.lastId ?? 0,
          at: newest.at,
        },
      ],
    ]),
  };
  expect(scopedForYou(newest, pending, preview)).toBe(false);
  expect(scopedForYou({ ...newest, at: newest.at + 1 }, pending, preview)).toBe(
    true,
  );
});
