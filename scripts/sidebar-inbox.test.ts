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
  expect(view.rows[0]!.epic.id).toBe("n"); // needs me: pinned
  expect(view.counts).toEqual({ you: 6, all: 8, done: 1 });
  expect(inboxView(rows, "done").rows.map((r) => r.epic.id)).toEqual(["d"]);
});

test("mentions", () => {
  expect(mentionsMe("oi @Gimenes!", ME, "gimenes")).toBe(true);
  expect(mentionsMe("email gimenes@deco.cx", ME)).toBe(false);
  expect(mentionsMe("@gimenesx", ME)).toBe(false);
});

test("sort: need on top (not done), then latest", () => {
  const rows = [
    { id: "old", pin: false, done: false, at: 1 },
    { id: "new", pin: false, done: false, at: 9 },
    { id: "need", pin: true, done: false, at: 0 },
    { id: "doneNeed", pin: true, done: true, at: 5 },
  ];
  expect(rows.sort(inboxOrder).map((r) => r.id)).toEqual([
    "need",
    "new",
    "doneNeed",
    "old",
  ]);
});

test("a thread you own is for you before one of its messages is loaded", () => {
  // The server opened it from your request in main: the request is in main, and the thread has no message yet.
  const room = {
    me: ME,
    epics: [
      epic("mine", { owner: ME, from_msg: 1, created: 5000 }),
      epic("theirs", { owner: "zip@deco.cx", from_msg: 2, created: 5000 }),
      epic("closed", { owner: ME, from_msg: 3, done: true }),
    ],
    messages: [],
  };
  const by = Object.fromEntries(
    inboxRows(room, () => []).map((r) => [r.epic.id, r]),
  );
  expect(by.mine!.forYou).toBe(true);
  expect(by.mine!.why).toEqual(["own"]);
  expect(by.mine!.at).toBe(5000);
  expect(by.theirs!.forYou).toBe(false);
  expect(by.closed!.forYou).toBe(false);
});

test("order: an ask on you pins a row, a thread wait alone does not", () => {
  const min = 60_000,
    now = 100 * 864e5;
  const at = (ago: number) => ({ ts: now - ago });
  const room = {
    me: ME,
    epics: ["stale", "ready", "review", "fresh", "news"].map((id) =>
      epic(id, { owner: ME }),
    ),
    messages: [
      // @vibe called you about it 19 h ago: it stood still for 3 days.
      msg("stale", "ai", "essa thread está parada", at(19 * 60 * min)),
      msg("ready", ME, "pronto", { kind: "agent", ...at(2 * min) }),
      msg("review", ME, "ok", at(12 * min)),
      // Made from your request a moment ago; only your agent wrote there since.
      msg("fresh", ME, "comecei", { kind: "agent", ...at(3 * min) }),
      msg("news", "zip@deco.cx", "olha", at(40 * min)),
    ],
  };
  const waits: Record<string, { ref: string }[]> = {
    stale: [{ ref: "estale" }],
    ready: [{ ref: "eready" }],
    review: [{ ref: "t1" }, { ref: "ereview" }],
    news: [{ ref: "unews" }],
  };
  const rows = inboxRows(room, (id) => waits[id] ?? []);
  const by = Object.fromEntries(rows.map((r) => [r.epic.id, r]));
  expect(rows.every((r) => r.forYou)).toBe(true);
  expect(by.stale!.need && !by.stale!.pin).toBe(true);
  expect(by.review!.pin && by.news!.pin).toBe(true);
  expect(inboxView(rows, "you").rows.map((r) => r.epic.id)).toEqual([
    "review",
    "news",
    "ready",
    "fresh",
    "stale",
  ]);
  // A yes or no still works: it is an ask.
  expect(inboxRows(room, () => true)[0]!.pin).toBe(true);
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
