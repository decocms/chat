import {
  createPillMemory,
  PILL_ROOMS,
} from "../web/features/list-pills/memory";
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

describe("the last pill you clicked (list-pills/memory.ts)", () => {
  const box = (values: Record<string, string> = {}) => ({
    values,
    getItem: (key: string) => values[key] ?? null,
    setItem: (key: string, value: string) => void (values[key] = value),
    removeItem: (key: string) => void delete values[key],
  });
  const load = (
    storage: ReturnType<typeof box>,
    account: string | null = "a",
  ) =>
    createPillMemory(
      () => storage,
      () => account,
    );
  const pc = roomPills(true),
    phone = roomPills(false);

  test("a new load finds the Inbox's pill and each room's own", () => {
    const storage = box();
    const page = load(storage);
    expect(page.inbox()).toBe("all");
    expect(page.room("r1", pc)).toBe("you");
    page.saveInbox("waiting");
    page.saveRoom("r1", "all");
    expect(page.room("r1", pc)).toBe("all");
    const next = load(storage);
    expect(next.inbox()).toBe("waiting");
    expect(next.room("r1", pc)).toBe("all");
    expect(next.room("r2", pc)).toBe("you");
  });
  test("reading saves nothing", () => {
    const storage = box();
    const page = load(storage);
    page.inbox();
    page.room("r1", pc);
    expect(Object.keys(storage.values)).toEqual([]);
  });
  test("an unknown or unavailable pill is Pra você, and stays saved for where it is available", () => {
    const storage = box({
      "vb:pills:a": JSON.stringify({
        inbox: "gone",
        rooms: [["r1", "gone"], "x", ["r2", "pins"]],
      }),
      "vb:pills:b": "{",
    });
    expect(load(storage).inbox()).toBe("all");
    expect(load(storage).room("r1", pc)).toBe("you");
    expect(load(storage).room("r2", phone)).toBe("you");
    expect(load(storage).room("r2", pc)).toBe("pins");
    expect(load(storage, "b").inbox()).toBe("all");
  });
  test("accounts are apart; the old Inbox key goes to the first one", () => {
    const storage = box({ "vb:smart-sidebar": "open" });
    expect(load(storage, "a").inbox()).toBe("open");
    expect(load(storage, "b").inbox()).toBe("all");
    expect(load(storage, "a").inbox()).toBe("open");
    expect(storage.values["vb:smart-sidebar"]).toBeUndefined();
  });
  test("two tabs: each keeps its own; the last click is the next load's", () => {
    const storage = box();
    const one = load(storage),
      two = load(storage);
    one.saveRoom("r1", "all");
    two.saveRoom("r1", "unread");
    two.saveInbox("open");
    one.saveRoom("r2", "all");
    expect(one.room("r1", pc)).toBe("all");
    expect(two.room("r1", pc)).toBe("unread");
    const next = load(storage);
    expect(next.room("r1", pc)).toBe("unread");
    expect(next.room("r2", pc)).toBe("all");
    expect(next.inbox()).toBe("open");
  });
  test("no storage, or no known account: the page's memory only", () => {
    const blocked = createPillMemory(
      () => {
        throw Error("blocked");
      },
      () => "a",
    );
    blocked.saveInbox("unread");
    blocked.saveRoom("r1", "all");
    expect(blocked.inbox()).toBe("unread");
    expect(blocked.room("r1", pc)).toBe("all");
    const storage = box();
    const nobody = load(storage, null);
    nobody.saveRoom("r1", "all");
    expect(nobody.room("r1", pc)).toBe("all");
    expect(Object.keys(storage.values)).toEqual([]);
  });
  test("the rooms are bounded: the ones clicked last stay", () => {
    const storage = box();
    const page = load(storage);
    for (let i = 0; i <= PILL_ROOMS; i++) page.saveRoom(`r${i}`, "all");
    expect(load(storage).room("r0", pc)).toBe("you");
    expect(load(storage).room(`r${PILL_ROOMS}`, pc)).toBe("all");
    expect(JSON.parse(storage.values["vb:pills:a"]!).rooms.length).toBe(
      PILL_ROOMS,
    );
  });
});
