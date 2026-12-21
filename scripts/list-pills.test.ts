import { describe, expect, test } from "bun:test";
import {
  INBOX_PILLS,
  arrangeList,
  conversationFacts,
  inboxFilter,
  inboxPill,
  listCounts,
  listShows,
  roomFilter,
  roomPills,
  type ListFilter,
  type ListRowFacts,
} from "../web/features/list-pills/model";
import {
  inboxCounts,
  threadFacts,
  type ThreadInboxRow,
} from "../web/features/application/threadInbox";

// The sidebar's pills, version B (Gimenes, deco.chat df22340d msgs 4726, 4745): #1554's ⇅ Mostrar filters are pills,
// and every list is newest first (msg 4594).
type Row = ListRowFacts & { id: string };
const row = (id: string, at: number, extra: Partial<Row> = {}): Row => ({
  id,
  at,
  unread: false,
  waitsOnYou: false,
  open: true,
  ...extra,
});
// Newest first is a, b, c, d, e. c and b are done threads, e is a DM.
const rows: Row[] = [
  row("c", 30, { open: false, unread: true }),
  row("a", 50),
  row("e", 10, { unread: true, waitsOnYou: true, open: false }),
  row("b", 40, { open: false }),
  row("d", 20, { unread: true, waitsOnYou: true }),
];
const ids = (filter: ListFilter, keep?: (row: Row) => boolean) =>
  arrangeList(rows, filter, (one) => one, keep).map((one) => one.id);

describe("list-pills: the pill → filter mapping", () => {
  test("the Inbox: Pra você and DMs show every row of their list; the other three are their own filter", () => {
    expect(INBOX_PILLS).toEqual(["all", "dms", "unread", "waiting", "open"]);
    expect(INBOX_PILLS.map(inboxFilter)).toEqual([
      "all",
      "all",
      "unread",
      "waiting",
      "open",
    ]);
  });

  test("a room: Pra você, Todas, Não lidas, and Fixados on a computer only (the pin button is gone)", () => {
    expect(roomPills(true)).toEqual(["you", "all", "unread", "pins"]);
    expect(roomPills(false)).toEqual(["you", "all", "unread"]);
    expect(roomPills(true).map(roomFilter)).toEqual([
      "all",
      "all",
      "unread",
      "all",
    ]);
  });

  test("a stored pill: the known ones stay, an unknown or missing one is Pra você", () => {
    for (const pill of INBOX_PILLS) expect(inboxPill(pill)).toBe(pill);
    expect(inboxPill("you")).toBe("all");
    expect(inboxPill(null)).toBe("all");
    expect(inboxPill(undefined)).toBe("all");
  });
});

describe("list-pills: arrangeList", () => {
  test("every filter is newest first, done or not, unread or not (no sort choice)", () => {
    expect(ids("all")).toEqual(["a", "b", "c", "d", "e"]);
  });

  test("Não lidas: bold or a red number", () => {
    expect(ids("unread")).toEqual(["c", "d", "e"]);
  });

  test("Esperando você: what asks you something", () => {
    expect(ids("waiting")).toEqual(["d", "e"]);
  });

  test("Abertas: open threads, no done thread and no DM", () => {
    expect(ids("open")).toEqual(["a", "d"]);
  });

  test("the open row is never left out, in its newest-first place", () => {
    expect(ids("waiting", (one) => one.id === "a")).toEqual(["a", "d", "e"]);
  });

  test("equal times keep the order they came in", () => {
    const same = [row("x", 5), row("y", 5), row("z", 5)];
    expect(arrangeList(same, "all", (one) => one).map((one) => one.id)).toEqual(
      ["x", "y", "z"],
    );
  });

  test("listShows is the one predicate", () => {
    const one = row("q", 1, { unread: true });
    expect(listShows("all", one)).toBe(true);
    expect(listShows("unread", one)).toBe(true);
    expect(listShows("waiting", one)).toBe(false);
    expect(listShows("open", one)).toBe(true);
  });
});

describe("list-pills: the numbers on the pills", () => {
  test("listCounts counts Não lidas and Esperando você", () => {
    expect(listCounts(rows, (one) => one)).toEqual({ unread: 3, waiting: 2 });
  });

  test("a DM: unread when bold or red, waiting on you when red, never an open thread", () => {
    expect(conversationFacts({ at: 7, red: 0, unread: true })).toEqual({
      at: 7,
      unread: true,
      waitsOnYou: false,
      open: false,
    });
    expect(conversationFacts({ at: 7, red: 2, unread: false })).toEqual({
      at: 7,
      unread: true,
      waitsOnYou: true,
      open: false,
    });
  });

  test("an Inbox thread: bold or red is unread, an ask waits on you, done is not open", () => {
    const thread = (
      key: string,
      extra: { strong?: boolean; red?: number; ask?: boolean; done?: boolean },
    ) =>
      ({
        key,
        item: { ts: 100, done: !!extra.done },
        status: "todo",
        done: false,
        strong: !!extra.strong,
        badge: { waits: [], count: extra.red ?? 0, level: "mentions" },
        ask: extra.ask ? { kind: "question" } : null,
      }) as unknown as ThreadInboxRow;
    expect(threadFacts(thread("a", { strong: true }))).toEqual({
      at: 100,
      unread: true,
      waitsOnYou: false,
      open: true,
    });
    expect(threadFacts(thread("b", { red: 1, ask: true, done: true }))).toEqual(
      { at: 100, unread: true, waitsOnYou: true, open: false },
    );
    expect(
      inboxCounts(
        [thread("a", { strong: true }), thread("b", { ask: true })],
        [conversationFacts({ at: 1, red: 1, unread: true })],
      ),
    ).toEqual({ unread: 2, waiting: 2 });
  });
});
