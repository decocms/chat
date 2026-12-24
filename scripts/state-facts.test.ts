// The state module's facts (shared/state/): one fixture of /api/me, the Inbox's threads and an open room. Every red
// number on screen is `badge`, every room's and DM's row is `roomRows` (no helper outside shared/state/ counts or
// orders them any more; divergences 1, 2, 8 and 9 of the one-state-module design, #1505, are the module's below).
import { describe, expect, test } from "bun:test";
import { facts } from "../shared/state/facts";
import {
  badge,
  conversationOrder,
  readPoint,
  roomRow,
  roomRows,
  roomUnread,
  threadBold,
  threadRows,
} from "../shared/state/select";
import type { Facts, MeBook, MeWait, Server } from "../shared/state/types";
import type { Room } from "../shared/room";
import type { InboxThread, MeResult } from "../shared/schemas";
import {
  inboxThreadRows,
  keepOpen,
  mentionedRooms,
  openPlace,
  type OpenPlace,
} from "../web/features/application/threadInbox";
import { stateBadge } from "../web/features/waits/badge";
import { changes, createState, draw } from "../web/features/state";
import {
  conversationEntries,
  roomsOnly,
  rowTitle,
} from "../web/features/home/model";
import { createPersonalSession } from "../web/features/state/account";
import { createOptimisticWaits } from "../web/features/waits/optimistic";
import type { HomeApi } from "../web/features/home/api";
import * as intents from "../web/features/state/intents";
import type { ClientClock } from "../web/lib/client/clock";
import { CONFIRM_MS } from "../shared/sendMetrics";
import {
  heldPlace,
  heldRow,
  type HeldRow,
} from "../web/features/room-sidebar/inbox";

const me = "ana@example.test";
const A = "aaaaaaaaaaaa",
  B = "bbbbbbbbbbbb",
  C = "cccccccccccc",
  G = "eeeeeeeeeeee",
  DM = `dm${"1".repeat(20)}`,
  OWN = `dm${"3".repeat(20)}`,
  SI = `si${"2".repeat(20)}`;

const book = (id: string, fields: Partial<MeBook> = {}): MeBook => ({
  id,
  title: id,
  folder: null,
  summary: null,
  updated_at: 0,
  created_at: 0,
  icon: null,
  busy_until: null,
  position: null,
  tint: null,
  opened_at: null,
  last_human_id: 0,
  last_agent_id: 0,
  read_id: 0,
  sandboxes_running: 0,
  members: me,
  ...fields,
});
const wait = (
  room: string,
  thread: string,
  ref: string,
  fields: Partial<MeWait> = {},
): MeWait => ({
  book_id: room,
  room,
  ref,
  thread,
  topic: null,
  author: "bia@example.test",
  author_name: "Bia",
  text: "oi",
  ts: 100,
  ...fields,
});
const thread = (
  room: string,
  id: string,
  ts: number,
  fields: Partial<InboxThread> = {},
): InboxThread => ({
  book_id: room,
  room,
  thread: id,
  title: id,
  why: ["wrote"],
  creator: null,
  creator_agent: null,
  last: {
    id: 5,
    author: me,
    author_name: "Ana",
    kind: null,
    name: null,
    via: null,
    text: "x",
  },
  ts,
  done: false,
  status: "todo",
  tasks: { done: 0, total: 0 },
  ...fields,
});

/** A: main unread for you, tA1 unread for you with an @, tA2 read, tA3 unread for you but dismissed.
 *  B: read, in folder f1, with a done thread. C: only an agent wrote (bold), in f1, tC1 unread for you but not loaded.
 *  A DM unread for you, a group read, your own DM, and the smart Inbox with its main and a thread unread for you. */
const fixture: MeResult = {
  email: me,
  name: "Ana",
  avatar: null,
  dm: OWN,
  v: "test",
  books: [
    book(A, { updated_at: 1000, read_id: 10, last_human_id: 12 }),
    book(B, {
      updated_at: 3000,
      read_id: 4,
      last_human_id: 4,
      rail_folder: "f1",
    }),
    book(C, {
      updated_at: 2000,
      read_id: 4,
      last_agent_id: 6,
      rail_folder: "f1",
    }),
    book(DM, {
      dm: 1,
      updated_at: 2500,
      read_id: 1,
      last_human_id: 3,
      members: `${me},bia@example.test`,
    }),
    book(G, { group: 1, updated_at: 1500, read_id: 9, last_human_id: 9 }),
    book(SI, { updated_at: 500, read_id: 1, last_agent_id: 2 }),
  ],
  friends: [],
  requests: [],
  sent: [],
  invites: [],
  people: [],
  waits: [
    wait(A, "main", "umain"),
    wait(A, "tA1", "utA1"),
    wait(A, "tA1", "m7", { ts: 300 }),
    wait(A, "tA3", "utA3", { thread_dismissed: 1 }),
    wait(C, "tC1", "utC1"),
    wait(DM, "main", "umain"),
    wait(SI, "main", "umain"),
    wait(SI, "tS1", "utS1"),
  ],
  counts: {
    [A]: { main: 1, tA1: 1, tA3: 1 },
    [C]: { tC1: 1 },
    [DM]: { main: 1 },
    [SI]: { main: 1, tS1: 1 },
  },
};
const inbox = [
  thread(A, "tA1", 500),
  thread(A, "tA2", 900),
  thread(A, "tA3", 800),
  thread(B, "tB1", 700),
  thread(B, "tB2", 950, { done: true, status: "done" }),
  thread(SI, "tS1", 990),
];
const server = (fields: Partial<Server> = {}): Server => ({
  account: me,
  me: fixture,
  threads: new Map(
    inbox.map((item) => [`${item.book_id}/${item.thread}`, item]),
  ),
  room: null,
  online: {},
  dismissed: new Map(),
  ...fields,
});

describe("badge: the red numbers", () => {
  const drawn = facts(server());
  test("a thread and a room: /api/me's counts, without a dismissed thread (tA3), as the room's list shows it", () => {
    expect(badge(drawn, { room: A })).toBe(2);
    expect(badge(drawn, { room: A, thread: "tA1" })).toBe(1);
    expect(badge(drawn, { room: A, thread: "tA2" })).toBe(0);
    expect(badge(drawn, { room: B })).toBe(0);
    expect(badge(drawn, { room: C, thread: "tC1" })).toBe(1);
    expect(badge(drawn, { room: SI })).toBe(2);
  });
  test("a folder and a closed rail folder: their rooms summed", () => {
    expect(badge(drawn, { folder: "f1" })).toBe(1);
    expect(badge(drawn, { rooms: [A, C] })).toBe(3);
  });
  test("the phone's tabs: the total is the tabs summed", () => {
    const tabs = {
      threads: badge(drawn, "threads"),
      rooms: badge(drawn, "rooms"),
      dms: badge(drawn, "dms"),
      inbox: badge(drawn, "all"),
    };
    expect(tabs).toEqual({ threads: 2, rooms: 1, dms: 1, inbox: 4 });
    expect(tabs.inbox).toBe(tabs.threads + tabs.rooms + tabs.dms);
  });
  test("divergence 2: the total leaves out the smart Inbox's main, as its tabs do", () => {
    expect(badge(drawn, { room: SI, thread: "main" })).toBe(1);
    expect(badge(drawn, "all")).toBe(4);
  });
  test("divergence 1: the Inbox's number leaves out what its list leaves out (dismissed, done, the smart Inbox's)", () => {
    // tA1 is a red row; tA3 is dismissed, tS1 is the smart Inbox's: no row, no number.
    expect(
      threadRows(drawn, "threads")
        .filter((row) => row.red)
        .map((row) => row.key),
    ).toEqual([`${A}/tA1`]);
    // tC1 has no Inbox page in this copy yet: the server's first page lists every thread with a u wait
    // (src/forYou.ts waitingSql, gapsSql), so it counts before the page comes.
    expect(badge(drawn, "threads")).toBe(2);
    const done = facts(
      server({
        room: {
          id: C,
          epics: [{ id: "tC1", title: "tC1", tasks: [], status: "done" }],
          messages: [],
          unread: [],
          dismissedThreads: [],
        } as unknown as Room,
      }),
    );
    expect(badge(done, "threads")).toBe(1);
    expect(badge(done, { room: C })).toBe(0);
  });
  test("divergence 9: a room has something to read for its red number or a bold main, not for any wait", () => {
    expect(roomUnread(drawn, A)).toBe(true);
    expect(roomUnread(drawn, C)).toBe(true);
    expect(roomUnread(drawn, B)).toBe(false);
    const asks = facts(
      server({
        me: {
          ...fixture,
          waits: [...fixture.waits, wait(B, "tB1", "t9")],
        },
      }),
    );
    expect(roomUnread(asks, B)).toBe(false);
  });
  test("the @ and the asks come from the waits", () => {
    const one = drawn.conversations.get(`${A}/tA1`)!;
    expect(one.mention).toBe(true);
    expect(one.asks.map((value) => value.ref)).toEqual(["utA1", "m7"]);
  });
});

describe("the one order", () => {
  test("threadRows: the Inbox's rows, in the order the Inbox draws them (conversationOrder)", () => {
    const rows = threadRows(facts(server()), "threads");
    // The newest first; unread plays no part (thread 000df478).
    expect(rows.map((row) => row.key)).toEqual([
      `${A}/tA2`,
      `${B}/tB1`,
      `${A}/tA1`,
    ]);
    // The Inbox's list draws the same rows (its pages' order, newest first), sorted by the same function.
    const listed = inboxThreadRows(
      facts(server()),
      "threads",
      new Set(inbox.map((item) => `${item.book_id}/${item.thread}`)),
      "mentions",
    );
    expect(
      listed
        .map((row) => ({ key: row.key, unread: row.strong, at: row.item.ts }))
        .sort(conversationOrder)
        .map((row) => row.key),
    ).toEqual(rows.map((row) => row.key));
  });
  test("a room's row is unread for its red number or a bold main", () => {
    const rows = new Map(
      roomRows(facts(server()), "all").map((row) => [row.room.id, row]),
    );
    expect(rows.get(A)).toMatchObject({ red: 2, unread: true });
    expect(rows.get(C)).toMatchObject({ red: 1, unread: true });
    expect(rows.get(G)).toMatchObject({ red: 0, unread: false });
  });
});

describe("roomRows: one row list for rooms and DMs", () => {
  const ids = (rows: { room: { id: string } }[]) =>
    rows.map((row) => row.room.id);
  test("one order (the newest first, unread or not), one set per list; the smart Inbox is in none", () => {
    const drawn = facts(server());
    expect(ids(roomRows(drawn, "all"))).toEqual([B, DM, C, G, A]);
    expect(ids(roomRows(drawn, "rooms"))).toEqual([B, C, A]);
    expect(ids(roomRows(drawn, "dms"))).toEqual([DM, G]);
    expect(ids(roomRows(drawn, { rooms: [SI, A] }))).toEqual([A, SI]);
    expect(ids(roomRows(drawn, { folder: "f1" }))).toEqual([B, C]);
    // The rail and the room grid (roomsOnly) are the rooms of Salas, in your order.
    expect(roomsOnly(fixture.books).map((room) => room.id)).toEqual([A, B, C]);
  });
  test("each row: its red number, bold, who wrote since you read and about how many", () => {
    const rows = new Map(
      roomRows(facts(server()), "all").map((row) => [row.room.id, row]),
    );
    expect(rows.get(A)).toMatchObject({
      kind: "rooms",
      red: 2,
      unread: true,
      news: "human",
      newCount: 2,
      at: 1000,
    });
    expect(rows.get(C)).toMatchObject({
      red: 1,
      unread: true,
      news: "agent",
      newCount: "dot",
    });
    expect(rows.get(DM)).toMatchObject({
      kind: "dms",
      self: false,
      red: 1,
      unread: true,
      news: "human",
    });
    expect(rows.get(G)).toMatchObject({
      kind: "dms",
      red: 0,
      unread: false,
      news: null,
      newCount: null,
    });
    // roomRow is the same row; roomUnread ("Marcar como lida") is its bold.
    for (const [id, row] of rows) {
      expect(roomRow(facts(server()), id)).toEqual(row);
      expect(roomUnread(facts(server()), id)).toBe(row.unread);
    }
  });
  test("the room on screen: its news are read, its red number stays", () => {
    const quiet = { ...fixture, counts: {}, waits: [] };
    const drawn = facts(server({ me: quiet }));
    expect(roomRow(drawn, A)).toMatchObject({ unread: true, news: "human" });
    expect(roomRow(drawn, A, A)).toMatchObject({
      unread: false,
      news: null,
      newCount: null,
    });
    expect(roomRow(facts(server()), DM, DM)).toMatchObject({
      red: 1,
      unread: true,
      news: null,
    });
  });
  test("divergence 8: your own DM is a DM row once written, new only for your agents' news", () => {
    const own = (fields: Partial<MeBook>) =>
      facts(
        server({
          me: {
            ...fixture,
            books: [
              ...fixture.books,
              book(OWN, {
                dm: 1,
                updated_at: 4000,
                read_id: 2,
                last_agent_id: 9,
                last_text: "pronto",
                ...fields,
              }),
            ],
          },
        }),
      );
    // Routine lines of your agents: not new (not bold), but by its time it is the newest.
    expect(ids(roomRows(own({}), "dms"))).toEqual([OWN, DM, G]);
    expect(roomRow(own({}), OWN)).toMatchObject({
      self: true,
      unread: false,
      news: null,
    });
    expect(roomUnread(own({}), OWN)).toBe(false);
    // A done post or a reply to you (last_news_id): new, the rail shows it, first in the list.
    expect(roomRow(own({ last_news_id: 5 }), OWN)).toMatchObject({
      self: true,
      unread: true,
      news: "agent",
    });
    expect(ids(roomRows(own({ last_news_id: 5 }), "dms"))).toEqual([
      OWN,
      DM,
      G,
    ]);
  });
  test("the rooms as drawn: a send moves the row up, a rename shows", () => {
    const base = server();
    const drawn = draw(base, [
      intents.sent(G, "main", 9000, intents.since(base, G, "main")),
      intents.rename(G, "Novo nome"),
    ]);
    const rows = roomRows(drawn, "dms");
    expect(ids(rows)).toEqual([G, DM]);
    expect(rows[0]).toMatchObject({ at: 9000, unread: false });
    expect(rows[0]!.room.title).toBe("Novo nome");
    expect(ids(roomRows(drawn, "all"))).toEqual([G, B, DM, C, A]);
    expect(draw(base, [])).toBe(facts(base));
  });
  test("one name in every list: a group without a title is named after its people", () => {
    const named = {
      ...fixture,
      books: fixture.books.map((room) =>
        room.id === G
          ? { ...room, title: "", members: `${me},bia@example.test` }
          : room,
      ),
    };
    const entries = conversationEntries(named);
    expect(rowTitle({ title: "" }, entries.get(G), "pt")).toBe(
      "bia@example.test",
    );
    expect(rowTitle({ title: "Sala" }, null, "pt")).toBe("Sala");
    expect(rowTitle({ title: null }, null, "pt")).toBe("deco.chat");
    expect(
      rowTitle({ title: null }, conversationEntries(fixture).get(OWN), "pt"),
    ).toBe("Você");
    expect(conversationEntries(fixture).get(DM)).toMatchObject({
      dm: { email: "bia@example.test", self: false },
    });
  });
});

describe("the open room is newer for its own threads", () => {
  const room = {
    id: A,
    epics: [
      { id: "tA1", title: "tA1", tasks: [], status: "done", last: 600 },
      { id: "tA2", title: "tA2", tasks: [], last: 2000 },
    ],
    messages: [{ id: 40, thread: "tA2", ts: 1900 }],
    unread: ["tA2"],
    dismissedThreads: [],
  } as unknown as Room;
  const drawn = facts(server({ room }));
  test("bold, the last message, the time and done come from the room", () => {
    expect(drawn.conversations.get(`${A}/tA2`)).toMatchObject({
      bold: true,
      lastId: 40,
      at: 2000,
      done: false,
      red: 0,
    });
    expect(drawn.conversations.get(`${A}/tA1`)).toMatchObject({
      done: true,
      red: 1,
    });
  });
  test("the red number is /api/me's, without the thread that the room says is done", () => {
    expect(badge(drawn, { room: A })).toBe(1);
  });
  test("the rows follow the room", () => {
    expect(threadRows(drawn, { room: A }).map((row) => row.key)).toEqual([
      `${A}/tA2`,
    ]);
  });
});

describe("read points", () => {
  test("a main's read point is /api/me's read_id", () => {
    expect(readPoint(facts(server()), A, "main")).toBe(10);
    expect(readPoint(facts(server()), "zzzzzzzzzzzz", "main")).toBe(0);
  });
  test("one read point for every thread of the room: a thread's is the room's, or its own when a copy has a further one", () => {
    const read = draw(server(), [intents.read(A, "tA1", 14)]);
    expect(readPoint(read, A, "main")).toBe(14);
    expect(readPoint(read, A, "tA1")).toBe(14);
    expect(readPoint(read, A, "tA3")).toBe(14);
  });
  test("a room's row and the unread line read the same point", () => {
    const read = draw(server(), [intents.read(A, "tA1", 14)]);
    expect(readPoint(read, A, "main")).toBe(
      read.conversations.get(`${A}/main`)!.readId,
    );
  });
  test("the read point as a room opened: your read a moment ago counts, this open's does not", () => {
    const { clock } = fakeClock();
    const state = createState({ clock });
    state.setMe(fixture);
    void state.act(intents.read(A, "main", 14));
    state.opened(A);
    void state.act(intents.read(A, "main", 20));
    expect(state.openedReadPoint(A)).toBe(14);
    expect(last(state.readPoint(A, "main"))).toBe(20);
    expect(state.openedReadPoint(B)).toBe(4); // not the room that opened: the server's
    state.opened("zzzzzzzzzzzz");
    expect(state.openedReadPoint("zzzzzzzzzzzz")).toBeUndefined();
  });
  test("a look from the Inbox reads the thread and not the room: the thread's unread line starts at its own point", () => {
    const { clock } = fakeClock();
    const state = createState({ clock });
    state.setMe(fixture);
    const seen = (id: number, read_id: number) =>
      state.setThreads([
        {
          book_id: A,
          thread: "tLook",
          ts: id,
          done: false,
          status: "todo",
          read_id,
          last: { id, author: "bia@example.com" },
        } as unknown as InboxThread,
      ]);
    seen(18, 17);
    state.opened(A);
    expect(state.openedReadPoint(A)).toBe(10);
    expect(state.openedReadPoint(A, "tLook")).toBe(17);
    expect(state.pointNow(A, "tLook")).toBe(17);
    // What this open reads does not move it.
    seen(18, 18);
    expect(state.openedReadPoint(A, "tLook")).toBe(17);
    expect(state.newest(A, "tLook").thread).toBe(18);
  });
  test("the news of a room is not a thread's news when the Inbox says whose it is, or when it is read", () => {
    const { clock } = fakeClock();
    const state = createState({ clock });
    state.setMe(fixture);
    const book = fixture.books.find((one) => one.id === A)!,
      last = Math.max(book.last_human_id, book.last_agent_id);
    const rows = (...ids: [string, number][]) =>
      state.setThreads(
        ids.map(
          ([thread, id]) =>
            ({
              book_id: A,
              thread,
              ts: id,
              done: false,
              status: "todo",
              read_id: 0,
              last: { id, author: "bia@example.com" },
            }) as unknown as InboxThread,
        ),
      );
    expect(last).toBeGreaterThan(book.read_id);
    // The Inbox is older than the account: the message can be in any thread.
    rows(["tQuiet", 3], ["tNews", 4]);
    expect(state.newest(A, "tQuiet")).toEqual({ room: last, thread: 3 });
    // The Inbox has it: it is in the other thread. A thread with no row can still lack one.
    rows(["tQuiet", 3], ["tNews", last]);
    expect(state.newest(A, "tQuiet")).toEqual({ room: 0, thread: 3 });
    expect(state.newest(A, "tNews")).toEqual({ room: 0, thread: last });
    expect(state.newest(A, "tUnknown")).toEqual({ room: last, thread: 0 });
    // All read: nothing to wait for.
    state.setMe({
      ...fixture,
      books: fixture.books.map((one) =>
        one.id === A ? { ...one, read_id: last } : one,
      ),
    });
    expect(state.newest(A, "main").room).toBe(0);
  });
  test("a room opened before /api/me came (a reload): the server's read point, without this open's read", () => {
    const { clock } = fakeClock();
    const state = createState({ clock });
    state.opened(A);
    expect(state.openedReadPoint(A)).toBeUndefined();
    state.setMe(fixture);
    void state.act(intents.read(A, "main", 20));
    expect(state.openedReadPoint(A)).toBe(10);
  });
});

describe("intents", () => {
  const base = server();
  test("read takes the number and the bold, and moves the read point", () => {
    const drawn = draw(base, [intents.read(A, "main", 12)]);
    expect(drawn.conversations.get(`${A}/main`)).toMatchObject({
      red: 0,
      bold: false,
      readId: 12,
    });
    expect(badge(drawn, "rooms")).toBe(0);
    expect(intents.read(A, "main", 12).confirmed(base)).toBe(false);
  });
  test("readRoom reads every conversation of the room", () => {
    const drawn = draw(base, [intents.readRoom(A)]);
    expect(badge(drawn, { room: A })).toBe(0);
    expect(drawn.conversations.get(`${A}/tA1`)?.mention).toBe(false);
  });
  test("read takes the thread's mention as its unread (msg 4051)", () => {
    const drawn = draw(base, [intents.read(A, "tA1", 0)]);
    const one = drawn.conversations.get(`${A}/tA1`);
    expect(one?.mention).toBe(false);
    expect(one?.asks).toEqual([]);
    // Another thread's mention stays: it was not on screen.
    expect(
      draw(base, [intents.read(A, "tA2", 0)]).conversations.get(`${A}/tA1`)
        ?.mention,
    ).toBe(true);
    const gone = {
      ...base,
      me: {
        ...base.me!,
        waits: base.me!.waits.filter((w) => w.thread !== "tA1"),
        counts: { ...base.me!.counts, [A]: { main: 1, tA3: 1 } },
      },
    };
    const onlyMention = {
      ...gone,
      me: {
        ...gone.me,
        waits: [...gone.me.waits, wait(A, "tA1", "m7", { ts: 300 })],
      },
    };
    expect(intents.read(A, "tA1", 0).confirmed(gone)).toBe(true);
    expect(intents.read(A, "tA1", 0).confirmed(onlyMention)).toBe(false);
  });
  test("arrived draws the activity of a conversation that no copy has yet; its number is the waits' guess", () => {
    const drawn = draw(base, [
      intents.arrived(B, "tB9", 5000, intents.since(base, B, "tB9")),
    ]);
    expect(drawn.conversations.get(`${B}/tB9`)).toMatchObject({
      red: 0,
      at: 5000,
    });
    expect(drawn.rooms.get(B)?.updated_at).toBe(5000);
  });
  test("resolve, dismiss, done and star", () => {
    let drawn = draw(base, [
      intents.resolve("m7", (value) => value.ref === "m7"),
      intents.dismiss(A, "tA2", 1e9, 1e9),
      intents.done(B, "tB1"),
      intents.star(B, 77),
    ]);
    expect(drawn.conversations.get(`${A}/tA1`)?.mention).toBe(false);
    expect(threadRows(drawn, "threads").map((row) => row.key)).toEqual([
      `${A}/tA1`,
    ]);
    expect(drawn.rooms.get(B)?.favorite_at).toBe(77);
    drawn = facts(base);
    expect(drawn.rooms.get(B)?.favorite_at).toBeUndefined();
  });
  test("of two intents with one key, the newer draws", () => {
    const drawn = draw(base, [
      intents.rename(B, "Um"),
      intents.rename(B, "Dois"),
    ]);
    expect(drawn.rooms.get(B)?.title).toBe("Dois");
  });
});

/** A clock whose timers run only when the test says so. */
function fakeClock() {
  const timers = new Map<number, { at: number; fn: () => void }>();
  let now = 0,
    next = 0;
  const clock: ClientClock = {
    schedule(fn, ms) {
      timers.set(++next, { at: now + ms, fn });
      return next;
    },
    cancel(handle) {
      timers.delete(handle as number);
    },
  };
  return {
    clock,
    advance(ms: number) {
      now += ms;
      for (const [id, timer] of [...timers].sort((a, b) => a[1].at - b[1].at))
        if (timer.at <= now) {
          timers.delete(id);
          timer.fn();
        }
    },
  };
}
const last = <T>(store: { subscribe(run: (value: T) => void): () => void }) => {
  let out!: T;
  store.subscribe((value) => (out = value))();
  return out;
};

describe("act", () => {
  test("a refused intent goes at once", async () => {
    const { clock } = fakeClock();
    const state = createState({ clock });
    state.setMe(fixture);
    const result = await state.act({
      ...intents.read(A, "main", 12),
      send: () => ({ ok: false, error: "forbidden" }),
    });
    expect(result.outcome).toBe("refused");
    expect(last(state.badge({ room: A }))).toBe(2);
  });
  test("an answered intent stays until /api/me shows it", async () => {
    const { clock, advance } = fakeClock();
    let rereads = 0;
    const state = createState({ clock, reread: () => rereads++ });
    state.setMe(fixture);
    await state.act({
      ...intents.read(A, "main", 12),
      send: () => ({ ok: true }),
    });
    expect(last(state.badge({ room: A }))).toBe(1);
    state.setMe({
      ...fixture,
      books: fixture.books.map((value) =>
        value.id === A ? { ...value, read_id: 12 } : value,
      ),
      counts: { ...fixture.counts, [A]: { tA1: 1, tA3: 1 } },
    });
    expect(last(state.badge({ room: A }))).toBe(1);
    advance(CONFIRM_MS);
    expect(rereads).toBe(0);
  });
  test("an intent that nothing confirms goes after CONFIRM_MS, and /api/me is read again", async () => {
    const { clock, advance } = fakeClock();
    let rereads = 0;
    const state = createState({ clock, reread: () => rereads++ });
    state.setMe(fixture);
    await state.act({
      ...intents.read(A, "main", 12),
      send: () => ({ ok: true }),
    });
    expect(last(state.badge({ room: A }))).toBe(1);
    advance(CONFIRM_MS);
    expect(last(state.badge({ room: A }))).toBe(2);
    expect(rereads).toBe(1);
  });
  test("another account clears every intent", async () => {
    const { clock } = fakeClock();
    const state = createState({ clock });
    state.setMe(fixture);
    await state.act(intents.done(A, "tA1"));
    expect(last(state.badge({ room: A }))).toBe(1);
    state.setMe({ ...fixture, email: "bia@example.test" });
    expect(last(state.badge({ room: A }))).toBe(2);
  });
});

describe("one read rule", () => {
  const base = server();
  const readA1 = intents.read(A, "tA1", 12);
  test("reading a thread takes its number and bold, and moves the room's read point, not its main's number", () => {
    const drawn = draw(base, [readA1]);
    expect(drawn.conversations.get(`${A}/tA1`)).toMatchObject({
      red: 0,
      bold: false,
    });
    expect(drawn.conversations.get(`${A}/main`)).toMatchObject({
      red: 1,
      readId: 12,
    });
    expect(badge(drawn, { room: A })).toBe(1);
  });
  test("a look reads the thread, not the room's read point (upto 0)", () => {
    const drawn = draw(base, [intents.read(A, "tA1", 0)]);
    expect(drawn.conversations.get(`${A}/main`)).toBe(
      facts(base).conversations.get(`${A}/main`),
    );
  });
  test("it is confirmed when /api/me has no u and no m for the thread and the read point", () => {
    expect(readA1.confirmed(base)).toBe(false);
    const read = server({
      me: {
        ...fixture,
        books: fixture.books.map((value) =>
          value.id === A ? { ...value, read_id: 12 } : value,
        ),
        waits: fixture.waits.filter((value) => value.ref !== "m7"),
        counts: { ...fixture.counts, [A]: { main: 1, tA3: 1 } },
      },
    });
    expect(readA1.confirmed(read)).toBe(true);
  });
  test("changes are the conversations that the intents changed", () => {
    expect(changes(base, draw(base, [])).size).toBe(0);
    expect([...changes(base, draw(base, [readA1])).keys()].sort()).toEqual([
      `${A}/main`,
      `${A}/tA1`,
    ]);
  });
  test("hold: the caller settles it; refused goes at once", () => {
    const { clock } = fakeClock();
    const state = createState({ clock });
    state.setMe(fixture);
    const child = state.hold(readA1);
    expect(last(state.badge({ room: A }))).toBe(1);
    child.settle("refused");
    expect(last(state.badge({ room: A }))).toBe(2);
  });
  test("the personal session's me draws the reads, the rows read the module", async () => {
    const { clock } = fakeClock();
    const state = createState({ clock });
    const personal = createPersonalSession(
      { me: async () => fixture } as unknown as HomeApi,
      { clock, waits: createOptimisticWaits(clock), changes: state.changes },
    );
    const stop = personal.server.subscribe((value) => state.setMe(value));
    await personal.refresh();
    expect(last(personal.state).me?.counts?.[A]).toEqual({
      main: 1,
      tA1: 1,
      tA3: 1,
    });
    state.hold(readA1).settle("ok");
    const drawn = last(personal.state);
    expect(drawn.me?.counts?.[A]).toEqual({ main: 1, tA3: 1 });
    expect(drawn.me?.waits.some((value) => value.ref === "utA1")).toBe(false);
    // The thread's mention is read with it (msg 4051).
    expect(drawn.me?.waits.some((value) => value.ref === "m7")).toBe(false);
    // A's main: read up to 12, its last message: no news on its row (the rail's mark), its red number stays.
    expect(roomRow(last(state.drawn), A)).toMatchObject({
      news: null,
      red: 1,
      unread: true,
    });
    // The server's copy is never drawn over: the module confirms with it.
    expect(last(personal.server)?.counts?.[A]?.tA1).toBe(1);
    state.hold(intents.readRoom(A)).settle("ok");
    expect(last(personal.state).me?.counts?.[A]).toBeUndefined();
    expect(roomRow(last(state.drawn), A)).toMatchObject({
      news: null,
      red: 0,
      unread: false,
    });
    stop();
    personal.dispose();
  });
});

describe("the waits overlay is drawn in the facts (withWaits)", () => {
  test("a reply's hidden u wait takes the number, an alert's guess adds one", () => {
    const waits = createOptimisticWaits();
    waits.source(() => fixture.waits);
    const state = createState({ waits });
    state.setMe(fixture);
    expect(last(state.badge("threads"))).toBe(2);
    const hidden = waits.hide(
      (value) => value.book_id === A && value.thread === "tA1",
    );
    expect(last(state.badge("threads"))).toBe(1);
    expect(last(state.drawn).conversations.get(`${A}/tA1`)?.mention).toBe(
      false,
    );
    hidden.settle("refused");
    expect(last(state.badge("threads"))).toBe(2);
    waits.arrive(B, "tB9");
    expect(last(state.badge("threads"))).toBe(3);
    expect(last(state.badge({ room: B }))).toBe(1);
    waits.forget(B, "tB9");
    expect(last(state.badge("threads"))).toBe(2);
    state.dispose();
  });
});

describe("the open thread stays in the room's list (thread 000df478)", () => {
  type Row = { epic: { id: string }; forYou: boolean; at: number };
  const row = (id: string, at: number, forYou = true): Row => ({
    epic: { id },
    forYou,
    at,
  });
  // The chip "Pra você": its rows by time, the open one at its held place.
  const draw = (all: Row[], held: HeldRow) =>
    heldRow(
      all.filter((one) => one.forYou).sort(conversationOrder),
      all,
      held,
    ).map((one) => one.epic.id);
  test("a clicked thread stays where it was, read and out of Pra você, until another opens", () => {
    let all = [row("e1", 50), row("e2", 40), row("e3", 30), row("e4", 20)];
    let held: HeldRow = null;
    const before = heldRow(
      all.filter((one) => one.forYou).sort(conversationOrder),
      all,
      held,
    );
    expect(before.map((one) => one.epic.id)).toEqual(["e1", "e2", "e3", "e4"]);
    // e3 opens; reading it, it no longer waits on you, and you answer in it (the newest now)
    held = heldPlace(held, "e3", before);
    all = all.map((one) =>
      one.epic.id === "e3" ? { ...one, forYou: false, at: 60 } : one,
    );
    expect(draw(all, held)).toEqual(["e1", "e2", "e3", "e4"]);
    expect(heldPlace(held, "e3", [])).toBe(held);
    // another opens: e3 leaves Pra você now
    held = heldPlace(held, "e1", before);
    expect(draw(all, held)).toEqual(["e1", "e2", "e4"]);
    // the main conversation: nothing held
    expect(heldPlace(held, "main", before)).toBeNull();
  });
});

describe("a red number is on its row; every list is newest first (Gimenes, df22340d msg 4594)", () => {
  // The bug (#1545): the rail counted a reply to you (a u wait, no m wait) while its row in Pra você showed nothing
  // at "Só menções". The row now shows its number; the list stays newest first (unread-first is the sort button's).
  test("a u wait is the row's number at every level; an m wait is the @", () => {
    const reply = [wait(A, "tA1", "utA1")];
    for (const level of ["mentions", "activity", "verbose"] as const) {
      expect(stateBadge({ waits: reply, count: 1, level })).toEqual({
        kind: "wait",
        count: 1,
      });
      expect(
        stateBadge({
          waits: [...reply, wait(A, "tA1", "m7")],
          count: 1,
          level,
        }),
      ).toEqual({ kind: "mention" });
      expect(stateBadge({ waits: [], count: 0, level })).toBeNull();
    }
  });

  type Line = { key: string; at: number; red: number };
  const line = (key: string, at: number, red = 0): Line => ({ key, at, red });
  const order = (lines: Line[]) =>
    [...lines].sort(conversationOrder).map((one) => one.key);

  test("a list is newest first: a red number or bold moves nothing", () => {
    expect(
      order([
        line("new", 90),
        line("reply", 10, 1),
        line("agent", 80),
        line("mention", 30, 1),
      ]),
    ).toEqual(["new", "agent", "mention", "reply"]);
  });

  test("the Inbox's rows: a thread unread for you stays under newer threads, with its number", () => {
    // A reply to you in an old thread (a u wait, no m wait), at "Só menções", under a newer thread.
    const tOld = thread(B, "tOld", 100);
    const tNew = thread(B, "tNew", 990);
    const drawn = facts(
      server({
        me: {
          ...fixture,
          waits: [wait(B, "tOld", "utOld")],
          counts: { [B]: { tOld: 1 } },
        },
        threads: new Map(
          [tOld, tNew].map((item) => [`${item.book_id}/${item.thread}`, item]),
        ),
      }),
    );
    const rows = inboxThreadRows(drawn, "threads", null, "mentions");
    expect(rows.map((row) => row.key)).toEqual([`${B}/tNew`, `${B}/tOld`]);
    const lines = rows
      .map((row) => ({ key: row.key, at: row.item.ts }))
      .sort(conversationOrder);
    expect(lines.map((one) => one.key)).toEqual([`${B}/tNew`, `${B}/tOld`]);
    expect(badge(drawn, "threads")).toBe(1);
    expect(
      stateBadge(rows.find((row) => row.key === `${B}/tOld`)!.badge!),
    ).toEqual({ kind: "wait", count: 1 });
  });

  test("the open row keeps its place while you read it, until another opens", () => {
    let lines = [line("b", 50), line("a", 90), line("c", 40)];
    const drawnAt = (keys: string[]) =>
      new Map(keys.map((key, index) => [key, index]));
    const first = order(lines);
    expect(first).toEqual(["a", "b", "c"]);
    let held: OpenPlace = openPlace(null, "c", drawnAt(first));
    // a new message in c while you read it: by time it would go to the top
    lines = lines.map((one) => (one.key === "c" ? { ...one, at: 99 } : one));
    const sorted = [...lines].sort(conversationOrder);
    expect(keepOpen(sorted, held).map((one) => one.key)).toEqual([
      "a",
      "b",
      "c",
    ]);
    expect(openPlace(held, "c", new Map())).toBe(held);
    // another opens: c goes to its place
    held = openPlace(held, "b", drawnAt(["a", "b", "c"]));
    expect(keepOpen(sorted, held).map((one) => one.key)).toEqual([
      "c",
      "b",
      "a",
    ]);
    expect(openPlace(held, null, drawnAt(["a"]))).toBeNull();
  });
});

describe("one thread map: every list of threads draws its rows from it", () => {
  const keys = (rows: { key: string }[]) => rows.map((row) => row.key);
  const pages = new Set(inbox.map((item) => `${item.book_id}/${item.thread}`));
  test("a wait does not move a room's main: its time stays the room's", () => {
    const tasked = {
      ...fixture,
      waits: [...fixture.waits, wait(B, "main", "t1", { ts: 9999 })],
    };
    expect(
      facts(server({ me: tasked })).conversations.get(`${B}/main`)?.at,
    ).toBe(3000);
    expect(
      facts(server({ me: tasked })).conversations.get(`${B}/main`)?.head,
    ).toBeNull();
  });
  test("a thread's head is its Inbox page's", () => {
    const one = facts(server()).conversations.get(`${A}/tA2`)!;
    expect(one.head).toBe(inbox[1]!);
    expect(facts(server()).conversations.get(`${A}/main`)?.head).toBeNull();
  });
  test("a thread that only a wait that asks you something knows has a head made from it; an unread (u) wait alone does not", () => {
    const asked = {
      ...fixture,
      waits: [
        ...fixture.waits,
        wait(B, "tB7", "m42", {
          topic: "Orçamento",
          author: "bia@example.test",
          author_name: "Bia",
          text: "pode aprovar?",
          ts: 4000,
        }),
      ],
      counts: { ...fixture.counts, [B]: { tB7: 1 } },
    };
    const drawn = facts(server({ me: asked }));
    expect(drawn.conversations.get(`${B}/tB7`)?.head).toMatchObject({
      title: "Orçamento",
      why: ["need"],
      ts: 4000,
      last: { id: 42, author_name: "Bia", text: "pode aprovar?" },
    });
    // tC1 has only its u wait: no head, so no row until a page has it (its number counts already).
    expect(drawn.conversations.get(`${C}/tC1`)?.head).toBeNull();
    // Every list has it, also one whose pages do not: it waits on you.
    const rows = inboxThreadRows(drawn, "threads", pages, "mentions");
    expect(keys(rows)).toEqual([
      `${B}/tB7`,
      `${A}/tA2`,
      `${B}/tB1`,
      `${A}/tA1`,
    ]);
    expect(rows[0]).toMatchObject({
      strong: true,
      ask: { kind: "ask", messageId: 42 },
      badge: { count: 1 },
    });
    expect(
      keys(inboxThreadRows(drawn, { room: B }, new Set(), "mentions")),
    ).toEqual([`${B}/tB7`]);
  });
  test("a list has the threads its own pages have, and one room's list only that room's", () => {
    const drawn = facts(server());
    expect(
      keys(
        inboxThreadRows(drawn, "threads", new Set([`${B}/tB1`]), "mentions"),
      ),
    ).toEqual([`${B}/tB1`, `${A}/tA1`]);
    expect(
      keys(inboxThreadRows(drawn, { room: A }, pages, "mentions")),
    ).toEqual([`${A}/tA2`, `${A}/tA1`]);
    expect(
      inboxThreadRows(drawn, { room: A }, pages, "mentions")[1],
    ).toMatchObject({
      key: `${A}/tA1`,
      strong: true,
      badge: { count: 1, level: "mentions" },
      ask: { kind: "ask" },
    });
  });
  test("the open room is newer for its threads' heads: its title, its newer last line and its time", () => {
    const room = {
      id: A,
      epics: [{ id: "tA2", title: "tA2 renomeada", tasks: [], last: 2000 }],
      messages: [
        {
          id: 40,
          thread: "tA2",
          ts: 1900,
          author: "bia@example.test",
          text: "subi a versão",
          kind: null,
        },
        {
          id: 41,
          thread: "tA2",
          ts: 1950,
          author: me,
          text: "apagada",
          deleted: 1,
        },
      ],
      names: { "bia@example.test": "Bia Lima" },
      unread: [],
      dismissedThreads: [],
    } as unknown as Room;
    const head = facts(server({ room })).conversations.get(`${A}/tA2`)!.head;
    expect(head).toMatchObject({
      title: "tA2 renomeada",
      ts: 2000,
      last: {
        id: 40,
        author: "bia@example.test",
        author_name: "Bia Lima",
        text: "subi a versão",
      },
    });
    // An older loaded line does not replace the page's newer one.
    const older = {
      ...room,
      messages: [{ id: 3, thread: "tA2", ts: 10, author: me, text: "velha" }],
    } as unknown as Room;
    expect(
      facts(server({ room: older })).conversations.get(`${A}/tA2`)!.head?.last,
    ).toBe(inbox[1]!.last);
  });
  test("the open room is newer for its threads' state and task count: 3/7 changes at once in the Inbox", () => {
    const task = (id: number, status: string) => ({ id, status, done: 0 });
    const room = {
      id: A,
      epics: [
        {
          id: "tA2",
          title: "tA2",
          status: "review",
          last: 2000,
          tasks: [task(1, "done"), task(2, "done"), task(3, "todo")],
        },
      ],
      messages: [],
      unread: [],
      dismissedThreads: [],
    } as unknown as Room;
    expect(
      facts(server({ room })).conversations.get(`${A}/tA2`)!.head,
    ).toMatchObject({
      status: "review",
      done: false,
      tasks: { done: 2, total: 3 },
    });
  });
  test("pages of every reader merge by key: the newest page's head is every list's", () => {
    const state = createState();
    state.setMe(fixture);
    state.setThreads(inbox);
    const read = () => {
      let value: Facts | undefined;
      state.drawn.subscribe((facts) => (value = facts))();
      return value!;
    };
    expect(read().conversations.get(`${A}/tA2`)?.head?.title).toBe("tA2");
    // Another list (a room's page, the pinned rooms' read) has a newer head of the same thread.
    state.setThreads([thread(A, "tA2", 1200, { title: "novo título" })]);
    const rows = inboxThreadRows(read(), "threads", pages, "mentions");
    expect(rows.find((row) => row.key === `${A}/tA2`)?.item).toMatchObject({
      title: "novo título",
      ts: 1200,
    });
    // The other threads stay.
    expect(keys(rows)).toEqual([`${A}/tA2`, `${B}/tB1`, `${A}/tA1`]);
    state.dispose();
  });
  test("what you did a moment ago is in every list and every number: an alert, done, a dismissal", () => {
    const base = server();
    const drawn = facts(base);
    expect(draw(base, [])).toBe(drawn);
    // An alert: the thread is at least that new.
    const alerted = draw(base, [
      intents.arrived(B, "tB1", 5000, intents.since(base, B, "tB1")),
    ]);
    expect(
      inboxThreadRows(alerted, "threads", pages, "mentions")[0],
    ).toMatchObject({
      key: `${B}/tB1`,
      item: { ts: 5000 },
    });
    // Done: out of every list and every number at once.
    const done = draw(base, [intents.done(A, "tA1")]);
    expect(keys(threadRows(done, "threads"))).toEqual([`${A}/tA2`, `${B}/tB1`]);
    expect(badge(done, "threads")).toBe(1);
    expect(badge(done, { room: A })).toBe(1);
    // A dismissal hides the thread while nothing newer than what you saw came.
    const pending = (seenId: number, at: number) =>
      draw(base, [intents.dismiss(A, "tA2", seenId, at)]);
    expect(keys(threadRows(pending(5, 900), "threads"))).not.toContain(
      `${A}/tA2`,
    );
    expect(keys(threadRows(pending(4, 900), "threads"))).toContain(`${A}/tA2`);
    expect(keys(threadRows(pending(5, 800), "threads"))).toContain(`${A}/tA2`);
    // The server's answer keeps it dismissed (Server.dismissed) until a page has it followed again.
    const answered = server({ dismissed: new Map([[`${A}/tA1`, 3]]) });
    expect(keys(threadRows(facts(answered), "threads"))).not.toContain(
      `${A}/tA1`,
    );
    expect(badge(facts(answered), "threads")).toBe(1);
    const refollowed = server({
      dismissed: new Map([[`${A}/tA1`, 3]]),
      threads: new Map(
        inbox.map((item) => [
          `${item.book_id}/${item.thread}`,
          item.thread === "tA1" ? { ...item, follow_revision: 4 } : item,
        ]),
      ),
    });
    expect(keys(threadRows(facts(refollowed), "threads"))).toContain(
      `${A}/tA1`,
    );
    // A mention after what you saw brings it back (tA1's m7).
    expect(
      keys(
        threadRows(draw(base, [intents.dismiss(A, "tA1", 5, 900)]), "threads"),
      ),
    ).toContain(`${A}/tA1`);
  });
});

describe("the other intents: each one refused, answered and lost (fake clock)", () => {
  /** /api/me with one room changed. */
  const withBook = (id: string, fields: Partial<MeBook>): MeResult => ({
    ...fixture,
    books: fixture.books.map((value) =>
      value.id === id ? { ...value, ...fields } : value,
    ),
  });
  type Case = {
    name: string;
    intent: () => ReturnType<typeof intents.star>;
    /** The fact as drawn: true when the intent shows. */
    shows: (drawn: Facts) => boolean;
    /** /api/me (or the threads) as the server has it once it did it. */
    confirm: (state: ReturnType<typeof createState>) => void;
  };
  const cases: Case[] = [
    {
      name: "star",
      intent: () => intents.star(B, 77),
      shows: (drawn) => drawn.rooms.get(B)?.favorite_at === 77,
      confirm: (state) => state.setMe(withBook(B, { favorite_at: 50 })),
    },
    {
      name: "rename",
      intent: () => intents.rename(B, "Novo"),
      shows: (drawn) => drawn.rooms.get(B)?.title === "Novo",
      confirm: (state) => state.setMe(withBook(B, { title: "Novo" })),
    },
    {
      name: "rail",
      intent: () =>
        intents.rail(
          [{ room: C }, { folder: "f2", rooms: [B] }],
          (server) =>
            server.me?.books.find((value) => value.id === B)?.rail_folder ===
            "f2",
        ),
      shows: (drawn) =>
        drawn.rooms.get(B)?.rail_folder === "f2" &&
        drawn.rooms.get(C)?.rail_folder === null &&
        drawn.folders.map((value) => value.id).join() === "f2",
      confirm: (state) => state.setMe(withBook(B, { rail_folder: "f2" })),
    },
    {
      name: "done",
      intent: () => intents.done(A, "tA1"),
      shows: (drawn) => !!drawn.conversations.get(`${A}/tA1`)?.done,
      confirm: (state) =>
        state.setThreads([thread(A, "tA1", 500, { done: true })]),
    },
    {
      name: "dismiss",
      intent: () => intents.dismiss(A, "tA2", 5, 900),
      shows: (drawn) => !!drawn.conversations.get(`${A}/tA2`)?.dismissed,
      confirm: (state) => state.setDismissed(A, "tA2", 2),
    },
    {
      name: "resolve",
      intent: () => intents.resolve(`${A}/m7`, (value) => value.ref === "m7"),
      shows: (drawn) => !drawn.conversations.get(`${A}/tA1`)?.mention,
      confirm: (state) =>
        state.setMe({
          ...fixture,
          waits: fixture.waits.filter((value) => value.ref !== "m7"),
        }),
    },
    {
      name: "sent",
      intent: () => intents.sent(G, "main", 9000, { thread: 1500, room: 1500 }),
      shows: (drawn) => drawn.rooms.get(G)?.updated_at === 9000,
      confirm: (state) => state.setMe(withBook(G, { updated_at: 8000 })),
    },
  ];
  const setup = () => {
    const { clock, advance } = fakeClock();
    let rereads = 0;
    const state = createState({ clock, reread: () => rereads++ });
    state.setMe(fixture);
    return { state, advance, rereads: () => rereads };
  };
  for (const one of cases) {
    test(`${one.name}: refused goes at once`, async () => {
      const { state } = setup();
      const result = await state.act({
        ...one.intent(),
        send: () => ({ ok: false, error: "forbidden" }),
      });
      expect(result.outcome).toBe("refused");
      expect(one.shows(last(state.drawn))).toBe(false);
    });
    test(`${one.name}: answered stays until the server's copy has it`, async () => {
      const { state, advance, rereads } = setup();
      let answer!: (value: unknown) => void;
      const acting = state.act({
        ...one.intent(),
        send: () => new Promise((resolve) => (answer = resolve)),
      });
      expect(one.shows(last(state.drawn))).toBe(true);
      answer({ ok: true });
      await acting;
      expect(one.shows(last(state.drawn))).toBe(true);
      one.confirm(state);
      advance(CONFIRM_MS);
      expect(rereads()).toBe(0);
    });
    test(`${one.name}: lost stays until CONFIRM_MS, then goes and /api/me is read again`, async () => {
      const { state, advance, rereads } = setup();
      await state.act({
        ...one.intent(),
        send: () => ({ ok: false, error: "timeout" }),
      });
      expect(one.shows(last(state.drawn))).toBe(true);
      advance(CONFIRM_MS - 1);
      expect(one.shows(last(state.drawn))).toBe(true);
      advance(1);
      expect(one.shows(last(state.drawn))).toBe(false);
      expect(rereads()).toBe(1);
    });
  }
  test("hold: a newer intent of the same key draws before the older one goes (the composer's ✓ Feito, then its send)", () => {
    const { state } = setup();
    const seen: boolean[] = [];
    const stop = state.drawn.subscribe((drawn) =>
      seen.push(!drawn.conversations.get(`${A}/tA1`)?.mention),
    );
    const resolveM7 = () =>
      intents.resolve(`${A}/m7`, (value) => value.ref === "m7");
    const held = state.hold(resolveM7());
    state.hold(resolveM7()).settle("ok");
    held.settle("refused");
    stop();
    // Hidden from the first hold on, never shown again in between.
    expect(seen.slice(1)).not.toContain(false);
    expect(seen.at(-1)).toBe(true);
  });
  test("the open room's done thread is done in the thread map, also once you leave the room", () => {
    const { state } = setup();
    state.setThreads(inbox);
    state.setRoom({
      id: A,
      epics: [{ id: "tA1", title: "tA1", status: "done", tasks: [] }],
      messages: [],
      unread: [],
      book: { title: "A", owner: me },
    } as unknown as Room);
    state.setRoom(null);
    expect(last(state.drawn).conversations.get(`${A}/tA1`)?.done).toBe(true);
  });
  test("the open room is newer for its title: every list of rooms shows it", () => {
    const { state } = setup();
    state.setRoom({
      id: B,
      epics: [],
      messages: [],
      book: { title: "Renomeada", owner: me },
    } as unknown as Room);
    expect(last(state.drawn).rooms.get(B)?.title).toBe("Renomeada");
  });
  test("the personal session's rooms are the facts' rooms: a star shows in me.books at once", async () => {
    const state = createState();
    const api = {
      me: async () => fixture,
    } as unknown as HomeApi;
    const personal = createPersonalSession(api, {
      changes: state.changes,
      facts: state.drawn,
    });
    personal.server.subscribe((value) => state.setMe(value));
    await personal.refresh();
    state.hold(intents.star(B, 77));
    expect(
      last(personal.state).me?.books.find((value) => value.id === B)
        ?.favorite_at,
    ).toBe(77);
    personal.dispose();
    state.dispose();
  });
});

describe("thread bold: new since you read it, everywhere (decision B, #1505)", () => {
  // Bruno replied in tB1 after Ana's read point: new for Ana, not for her (no red number, level "mentions").
  const bruno = {
    id: 9,
    author: "bruno@example.test",
    author_name: "Bruno",
    kind: null,
    name: null,
    via: null,
    text: "revisei",
  };
  const withPage = (fields: Partial<InboxThread>) =>
    server({
      threads: new Map([
        ...server().threads,
        [`${B}/tB1`, thread(B, "tB1", 700, fields)],
      ]),
    });
  const row = (drawn: Facts, key = `${B}/tB1`) =>
    inboxThreadRows(drawn, "threads", null, "mentions").find(
      (one) => one.key === key,
    );
  test("a newer line than the page's read point is bold with no red number", () => {
    const drawn = facts(
      withPage({ last: bruno, read_id: 5, why: ["mentioned"] }),
    );
    expect(row(drawn)).toMatchObject({ strong: true, badge: { count: 0 } });
    expect(threadBold(drawn.conversations.get(`${B}/tB1`)!)).toBe(true);
    // The red numbers and the phone's @ on a room (a mention unread for you) do not move.
    expect(badge(drawn, { room: B })).toBe(0);
    expect(
      mentionedRooms(inboxThreadRows(drawn, "threads", null, "mentions")).has(
        B,
      ),
    ).toBe(false);
  });
  test("read up to the last line, no read point (a row from before it), or your own last line: plain", () => {
    expect(row(facts(withPage({ last: bruno, read_id: 9 })))?.strong).toBe(
      false,
    );
    expect(row(facts(withPage({ last: bruno })))?.strong).toBe(false);
    expect(
      row(facts(withPage({ last: { ...bruno, author: me }, read_id: 2 })))
        ?.strong,
    ).toBe(false);
    // Your agent's line is news, as in the room (unreadLine).
    expect(
      row(
        facts(
          withPage({
            last: { ...bruno, author: me, kind: "agent" },
            read_id: 2,
          }),
        ),
      )?.strong,
    ).toBe(true);
  });
  test("a red number is bold whatever the read point; a dismissed thread is plain", () => {
    const drawn = facts(server());
    expect(row(drawn, `${A}/tA1`)?.strong).toBe(true);
    expect(
      threadBold({ ...drawn.conversations.get(`${A}/tA1`)!, dismissed: true }),
    ).toBe(false);
  });
  test("the open room is newer: its unread decides, over the page's read point", () => {
    const room = (unread: string[]) =>
      ({
        id: B,
        epics: [{ id: "tB1", title: "tB1", tasks: [], last: 700 }],
        messages: [{ id: 9, thread: "tB1", ts: 700 }],
        unread,
        dismissedThreads: [],
      }) as unknown as Room;
    const read = facts({
      ...withPage({ last: bruno, read_id: 5 }),
      room: room([]),
    });
    expect(threadBold(read.conversations.get(`${B}/tB1`)!)).toBe(false);
    expect(row(read)?.strong).toBe(false);
    const unread = facts({
      ...withPage({ last: bruno, read_id: 9 }),
      room: room(["tB1"]),
    });
    expect(threadBold(unread.conversations.get(`${B}/tB1`)!)).toBe(true);
    expect(row(unread)?.strong).toBe(true);
  });
  test("reading the thread makes it plain in every list at once, until the page has the read point", () => {
    const before = withPage({ last: bruno, read_id: 5 });
    const read = intents.read(B, "tB1", 0);
    const drawn = draw(before, [read]);
    expect(row(drawn)?.strong).toBe(false);
    expect(threadRows(drawn, { room: B })[0]?.unread).toBe(false);
    expect(read.confirmed(before)).toBe(false);
    expect(read.confirmed(withPage({ last: bruno, read_id: 9 }))).toBe(true);
    // A main's read keeps its own rule.
    expect(
      draw(server(), [intents.read(A, "main", 12)]).conversations.get(
        `${A}/main`,
      )?.readId,
    ).toBe(12);
  });
});
