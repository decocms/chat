import { describe, expect, test } from "bun:test";
import {
  DEFAULT_PREFS,
  NO_MENU_PREFS,
  arrangeList,
  conversationFacts,
  isDefaultPrefs,
  listOrderKey,
  listPrefs,
  listSorts,
  readListOrder,
  roomList,
  withListPrefs,
  writeListOrder,
  type ListPrefs,
  type ListRowFacts,
} from "../web/features/list-order/model";

type Row = ListRowFacts & { id: string };
const row = (id: string, at: number, extra: Partial<Row> = {}): Row => ({
  id,
  at,
  notified: false,
  done: false,
  waitsOnYou: false,
  youWroteLast: false,
  ...extra,
});
// Newest first is a, b, c, d, e.
const rows: Row[] = [
  row("c", 30, { done: true, youWroteLast: true }),
  row("a", 50, { youWroteLast: true }),
  row("e", 10, { notified: true, waitsOnYou: true }),
  row("b", 40, { done: true }),
  row("d", 20, { notified: true }),
];
const ids = (prefs: ListPrefs, keep?: (row: Row) => boolean) =>
  arrangeList(rows, prefs, (one) => one, keep).map((one) => one.id);

describe("list-order arrangeList", () => {
  test("Recentes (default): newest first, done or not, notified or not", () => {
    expect(ids(DEFAULT_PREFS)).toEqual(["a", "b", "c", "d", "e"]);
  });
  test("Notificações primeiro: the notified rows first, each part newest first", () => {
    expect(ids({ show: "all", sort: "notif" })).toEqual([
      "d",
      "e",
      "a",
      "b",
      "c",
    ]);
  });
  test("Abertas primeiro: open rows newest first, then done rows newest first (#1090)", () => {
    expect(ids({ show: "all", sort: "open" })).toEqual([
      "a",
      "d",
      "e",
      "b",
      "c",
    ]);
  });
  test("Esperando você: only the rows that wait on you", () => {
    expect(ids({ show: "you", sort: "recent" })).toEqual(["e"]);
  });
  test("Esperando resposta: you wrote last and the row is not done", () => {
    expect(ids({ show: "them", sort: "recent" })).toEqual(["a"]);
  });
  test("the open row is never left out by Mostrar", () => {
    expect(
      ids({ show: "you", sort: "recent" }, (one) => one.id === "b"),
    ).toEqual(["b", "e"]);
  });
  test("equal times keep the order they came in", () => {
    const same = [row("x", 5), row("y", 5), row("z", 5)];
    expect(
      arrangeList(same, DEFAULT_PREFS, (one) => one).map((one) => one.id),
    ).toEqual(["x", "y", "z"]);
  });
  test("no menu yet (the phone's lists): the red rows first, as before the menu", () => {
    expect(ids(NO_MENU_PREFS)).toEqual(["d", "e", "a", "b", "c"]);
  });
});

describe("list-order prefs", () => {
  test("a stored choice is checked: unknown values are the default", () => {
    expect(listPrefs("inbox", undefined)).toEqual(DEFAULT_PREFS);
    expect(listPrefs("inbox", "open")).toEqual(DEFAULT_PREFS);
    expect(listPrefs("inbox", { show: "later", sort: "alpha" })).toEqual(
      DEFAULT_PREFS,
    );
    expect(listPrefs(roomList("r1"), { show: "them", sort: "open" })).toEqual({
      show: "them",
      sort: "open",
    });
  });
  test("the DMs have no Abertas primeiro", () => {
    expect(listSorts("dms")).toEqual(["recent", "notif"]);
    expect(listSorts("inbox")).toEqual(["recent", "notif", "open"]);
    expect(listPrefs("dms", { show: "you", sort: "open" })).toEqual({
      show: "you",
      sort: "recent",
    });
  });
  test("isDefaultPrefs", () => {
    expect(isDefaultPrefs(DEFAULT_PREFS)).toBe(true);
    expect(isDefaultPrefs({ show: "all", sort: "notif" })).toBe(false);
    expect(isDefaultPrefs({ show: "you", sort: "recent" })).toBe(false);
  });
});

describe("list-order storage: per list, per person", () => {
  const memory = () => {
    const data = new Map<string, string>();
    return {
      data,
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
      removeItem: (key: string) => void data.delete(key),
    };
  };
  test("one key per person; each list keeps its own choice", () => {
    const storage = memory();
    let ana = readListOrder(storage, "ana@example.com");
    ana = withListPrefs(ana, roomList("r1"), { show: "all", sort: "open" });
    ana = withListPrefs(ana, "dms", { show: "you", sort: "recent" });
    writeListOrder(storage, "ana@example.com", ana);
    const back = readListOrder(storage, "Ana@Example.com");
    expect(listPrefs(roomList("r1"), back[roomList("r1")])).toEqual({
      show: "all",
      sort: "open",
    });
    expect(listPrefs("dms", back.dms)).toEqual({ show: "you", sort: "recent" });
    expect(listPrefs(roomList("r2"), back[roomList("r2")])).toEqual(
      DEFAULT_PREFS,
    );
    expect(listPrefs("inbox", back.inbox)).toEqual(DEFAULT_PREFS);
    expect(readListOrder(storage, "bruno@example.com")).toEqual({});
    expect(storage.data.has(listOrderKey("ana@example.com"))).toBe(true);
  });
  test("back to the default drops the list, and the key when nothing is left", () => {
    const storage = memory();
    let ana = withListPrefs({}, "inbox", { show: "all", sort: "notif" });
    writeListOrder(storage, "ana@example.com", ana);
    ana = withListPrefs(ana, "inbox", DEFAULT_PREFS);
    writeListOrder(storage, "ana@example.com", ana);
    expect(storage.data.size).toBe(0);
  });
  test("broken JSON or no storage reads as nothing", () => {
    const storage = memory();
    storage.setItem(listOrderKey("ana@example.com"), "{not json");
    expect(readListOrder(storage, "ana@example.com")).toEqual({});
    expect(readListOrder(null, "ana@example.com")).toEqual({});
    expect(readListOrder(storage, "")).toEqual({});
  });
});

describe("list-order conversationFacts", () => {
  const room = (last_by: string | null, last_agent?: number) => ({
    last_by,
    last_agent,
  });
  test("a DM waits on you with a red number; you wrote last when its newest line is yours", () => {
    expect(
      conversationFacts(
        { at: 1, red: 2, room: room("bruno@example.com") },
        "ana@example.com",
      ),
    ).toEqual({
      at: 1,
      notified: true,
      done: false,
      waitsOnYou: true,
      youWroteLast: false,
    });
    expect(
      conversationFacts(
        { at: 1, red: 0, room: room("ana@example.com") },
        "ana@example.com",
      ).youWroteLast,
    ).toBe(true);
  });
  test("your agent's line and your own DM wait on nobody", () => {
    expect(
      conversationFacts(
        { at: 1, red: 0, room: room("ana@example.com", 1) },
        "ana@example.com",
      ).youWroteLast,
    ).toBe(false);
    expect(
      conversationFacts(
        { at: 1, red: 0, self: true, room: room("ana@example.com") },
        "ana@example.com",
      ).youWroteLast,
    ).toBe(false);
  });
});
