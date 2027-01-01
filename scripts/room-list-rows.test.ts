// A room's thread list (InboxList) draws again only the rows that say something new. The room and its bridge are new
// objects at each event of the room (room-scope/controller.ts), and the list must not draw all its rows for that.
//   bun test scripts/room-list-rows.test.ts
import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import * as svelte from "svelte/internal/client";
import type { Epic, Message, Room } from "../shared/room";
import type { MeWait } from "../shared/state/types";
import type { SidebarBridge } from "../web/app/sidebar";
import { createThreadList } from "../web/features/room-sidebar/list/list.svelte";
import type { InboxListProps } from "../web/features/room-sidebar/list/types";
import { createCell } from "../web/lib/cell.svelte";

const ME = "ana@example.test",
  BIA = "bia@example.test",
  CAIO = "caio@example.test";
const page = globalThis as unknown as Record<string, unknown>;
const kept = { document: page.document, localStorage: page.localStorage };
beforeAll(() => {
  const saved = new Map<string, string>();
  page.document = { cookie: "" };
  page.localStorage = {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => void saved.set(key, value),
    removeItem: (key: string) => void saved.delete(key),
  };
});
afterAll(() => Object.assign(page, kept));
let stop = () => {};
afterEach(() => stop());

const epics = Array.from(
  { length: 12 },
  (_, at) =>
    ({
      id: `t${at}`,
      title: `Thread ${at}`,
      owner: BIA,
      status: "doing",
      created: 1,
      last: 1000 - at,
      tasks: [],
      from_msg: null,
    }) as unknown as Epic,
);
/** The list of a room, as the room's controller feeds it: `event` gives a new room and a new bridge each time. */
function listOf(more: Partial<InboxListProps> = {}) {
  const facts = {
    bold: new Set<string>(),
    waits: [] as MeWait[],
    names: { [BIA]: "Bia", [CAIO]: "Caio" } as Record<string, string>,
    pictures: 1,
    minute: 0,
    messages: epics.map(
      (epic, at) =>
        ({
          id: at + 1,
          thread: epic.id,
          author: BIA,
          text: `Linha ${at}`,
          ts: 1000 - at,
        }) as Message,
    ),
  };
  const bridge = (): SidebarBridge => ({
    t: words,
    ago: (ts) => `${facts.minute + 1000 - ts} min`,
    name: (email) => facts.names[email] ?? email,
    avatarVersion: () => facts.pictures,
    epicBusy: () => null,
    waitsIn: (thread) => facts.waits.filter((wait) => wait.thread === thread),
    needsYouIn: () => 0,
    boldIn: (thread) => facts.bold.has(thread),
    notificationLevel: () => "mentions",
  });
  const room = () =>
    ({
      id: "sala",
      me: ME,
      at: 1,
      book: { title: "Sala" },
      members: [ME, BIA],
      epics,
      messages: [...facts.messages],
      unread: [...facts.bold],
    }) as unknown as Room;
  const props = createCell<InboxListProps>({
    room: room(),
    vb: bridge(),
    thread: "main",
    lang: "pt",
    onopen() {},
    onmenu: () => () => {},
    ...more,
  });
  let list!: ReturnType<typeof createThreadList>;
  stop = svelte.effect_root(() => {
    list = createThreadList(
      () => props.current,
      () => false,
    );
  });
  svelte.flush();
  list.pill.pick("all");
  svelte.flush();
  let drawn = list.drawn;
  return {
    facts,
    list,
    /** An event of the room, and the threads whose rows are drawn again. */
    event(next: Partial<InboxListProps> = {}) {
      props.set({ ...props.peek(), room: room(), vb: bridge(), ...next });
      svelte.flush();
      const before = new Set(drawn);
      drawn = list.drawn;
      return drawn.filter((row) => !before.has(row)).map((row) => row.id);
    },
  };
}
const words = (text: string) => text;
const message = (thread: string, more: Partial<Message> = {}) =>
  ({ id: 99, thread, author: BIA, text: "Nova", ts: 2000, ...more }) as Message;

test("an event that says nothing new draws no row", () => {
  const { event, facts, list } = listOf();
  const { pills } = list;
  expect(list.drawn.length).toBe(12);
  expect(event()).toEqual([]);
  // An answer of /api/me gives the same waits in new objects.
  const wait = { book_id: "sala", thread: "t1", ref: "m2", text: "Pode ver?" };
  facts.waits = [{ ...wait, author: BIA, author_name: "Bia", ts: 1 } as MeWait];
  expect(event()).toEqual(["t1"]);
  facts.waits = facts.waits.map((one) => ({ ...one }));
  expect(event()).toEqual([]);
  expect(list.pills).toBe(pills);
});
test("one new message draws one row", () => {
  const { event, facts } = listOf();
  facts.messages.push(message("t0"));
  expect(event()).toEqual(["t0"]);
  facts.messages.push(message("main", { id: 100 }));
  expect(event()).toEqual([]);
});
test("a row that goes up draws itself and the rows whose digit it takes", () => {
  const { event, facts, list } = listOf();
  facts.messages.push(message("t2"));
  expect(event()).toEqual(["t2", "t0", "t1"]);
  expect(list.drawn.slice(0, 4).map((row) => row.shortcut?.aria)).toEqual(
    [1, 2, 3, 4].map((digit) => expect.stringContaining(`+${digit}`)),
  );
});
test("one thread read, or opened, draws its row", () => {
  const { event, facts } = listOf();
  facts.bold.add("t3");
  expect(event()).toEqual(["t3"]);
  facts.bold.delete("t3");
  expect(event()).toEqual(["t3"]);
  expect(event({ thread: "t4" })).toEqual(["t4"]);
  expect(event({ menuThread: "t5" })).toEqual(["t5"]);
  expect(event({ drafts: new Map([["t6", "Rascunho"]]) })).toEqual(["t6"]);
});
test("words in the search draw no row", () => {
  const { list } = listOf();
  const before = list.drawn;
  list.search({ text: "Th", person: "" });
  svelte.flush();
  list.search({ text: "Thr", person: "" });
  svelte.flush();
  expect(list.searching).toBe(true);
  expect(list.drawn).toBe(before);
});
test("the names, the pictures and the times that a row says stay true", () => {
  const { event, facts, list } = listOf();
  const everyRow = list.drawn.map((row) => row.id);
  facts.messages.push(message("t0", { author: CAIO }));
  facts.waits.push({
    book_id: "sala",
    thread: "t1",
    ref: "m2",
    text: "Pode ver?",
    author: CAIO,
    author_name: null,
    ts: 1,
  } as unknown as MeWait);
  expect(event()).toEqual(["t0", "t1"]);
  // Who wrote last in t0, and who asks in t1.
  facts.names[CAIO] = "Caio Souza";
  expect(event()).toEqual(["t0", "t1"]);
  expect(list.bridge.name(CAIO)).toBe("Caio Souza");
  facts.pictures++;
  expect(event()).toEqual(everyRow);
  facts.minute++;
  expect(event()).toEqual(everyRow);
});

test("the foot of Pra você asks for more threads of the room's copy first, then for the server's next page", () => {
  let asked = 0;
  const scope = (paging = false) => ({
    ids: new Set<string>(),
    complete: false,
    previewLimit: 2,
    loading: false,
    paging,
    more: () => void asked++,
  });
  const { event, facts, list } = listOf({ scopedForYou: scope() });
  // Five threads are yours: you wrote in them.
  facts.messages = facts.messages.map((one, at) =>
    at < 5 ? { ...one, author: ME } : one,
  );
  event();
  list.pill.pick("you");
  svelte.flush();
  const shown = () => list.drawn.map((row) => row.id);
  const { key } = list.footAsk();
  expect(list.foot).toBe("more");
  expect(shown()).toEqual(["t0", "t1"]);
  // A page is on its way: nothing more is asked.
  event({ scopedForYou: scope(true) });
  list.footAsk().ask();
  svelte.flush();
  expect(shown()).toEqual(["t0", "t1"]);
  event({ scopedForYou: scope() });
  list.footAsk().ask();
  svelte.flush();
  expect(shown()).toEqual(["t0", "t1", "t2", "t3"]);
  // The foot looks again when a page landed (nearEnd.ts).
  expect(list.footAsk().key).not.toBe(key);
  list.footAsk().ask();
  svelte.flush();
  expect(shown()).toEqual(["t0", "t1", "t2", "t3", "t4"]);
  expect(asked).toBe(0);
  list.footAsk().ask();
  expect(asked).toBe(1);
});
