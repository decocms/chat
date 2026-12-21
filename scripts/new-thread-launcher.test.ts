// "Nova thread" (web/features/app-navigation/newThreadLauncher.ts, approved mock v2): the picker's groups and its
// first room, ⌘↑ / ⌘↓ and ⌘1…⌘9, the key that opens it, and the draft that Esc keeps.
import { describe, expect, test } from "bun:test";
import type { MeResult } from "../shared/schemas";
import { threadRooms } from "../web/features/app-navigation/newThread";
import {
  cycleRoom,
  defaultRoom,
  draftKey,
  dropDraft,
  isLauncherShortcut,
  keepDraft,
  launcherKey,
  pickerGroups,
  readDraft,
} from "../web/features/app-navigation/newThreadLauncher";

const book = (id: string, title: string, opened_at: number) =>
  ({
    id,
    title,
    folder: null,
    dm: null,
    updated_at: 0,
    created_at: 0,
    opened_at,
  }) as unknown as MeResult["books"][number];

// Twelve rooms, opened from r01 (last) to r12 (first): threadRooms puts r01 first.
const rooms = threadRooms(
  Array.from({ length: 12 }, (_, index) => {
    const n = String(index + 1).padStart(2, "0");
    return book(
      `room0000${n}aa`,
      `Sala ${String.fromCharCode(76 - index)}`,
      100 - index,
    );
  }),
);

describe("pickerGroups", () => {
  test("Recentes: the nine rooms opened last, in that order; Outras salas: the rest by name", () => {
    const { recent, others } = pickerGroups(rooms);
    expect(recent.map((room) => room.id)).toEqual(
      rooms.slice(0, 9).map((room) => room.id),
    );
    expect(others.map((room) => room.title)).toEqual([
      "Sala A",
      "Sala B",
      "Sala C",
    ]);
  });

  test("fewer than nine rooms: all are recent", () => {
    const { recent, others } = pickerGroups(rooms.slice(0, 3));
    expect(recent).toHaveLength(3);
    expect(others).toHaveLength(0);
  });
});

describe("defaultRoom", () => {
  test("the room on screen when you can post a thread in it", () => {
    expect(defaultRoom(rooms, rooms[4]!.id)).toBe(rooms[4]!.id);
  });
  test("else the room you opened last (the Inbox, a DM)", () => {
    expect(defaultRoom(rooms, "si0123456789abcdef0123")).toBe(rooms[0]!.id);
    expect(defaultRoom(rooms, null)).toBe(rooms[0]!.id);
  });
  test("no rooms: none", () => {
    expect(defaultRoom([], null)).toBeNull();
  });
});

describe("cycleRoom", () => {
  const order = ["a", "b", "c"];
  test("⌘↓ goes to the next room and around the end", () => {
    expect(cycleRoom(order, "a", 1)).toBe("b");
    expect(cycleRoom(order, "c", 1)).toBe("a");
  });
  test("⌘↑ goes to the room before and around the start", () => {
    expect(cycleRoom(order, "b", -1)).toBe("a");
    expect(cycleRoom(order, "a", -1)).toBe("c");
  });
  test("an unknown room starts at an end; no rooms, none", () => {
    expect(cycleRoom(order, "z", 1)).toBe("a");
    expect(cycleRoom(order, null, -1)).toBe("c");
    expect(cycleRoom([], "a", 1)).toBeNull();
  });
});

const key = (
  init: Partial<KeyboardEvent> & { key: string; code?: string },
): Pick<
  KeyboardEvent,
  "key" | "code" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey"
> => ({
  code: "",
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...init,
});

describe("launcherKey", () => {
  test("⌘Enter makes the thread and stays; ⌘↑ / ⌘↓ step; ⌘1…⌘9 pick a recent room", () => {
    expect(launcherKey(key({ key: "Enter", metaKey: true }), true)).toEqual({
      kind: "stay",
    });
    expect(launcherKey(key({ key: "ArrowUp", metaKey: true }), true)).toEqual({
      kind: "cycle",
      step: -1,
    });
    expect(launcherKey(key({ key: "ArrowDown", metaKey: true }), true)).toEqual(
      { kind: "cycle", step: 1 },
    );
    expect(
      launcherKey(key({ key: "3", code: "Digit3", metaKey: true }), true),
    ).toEqual({ kind: "slot", index: 2 });
  });
  test("Ctrl off a Mac; plain keys, ⌘0, Shift and Alt are the field's", () => {
    expect(launcherKey(key({ key: "Enter", ctrlKey: true }), false)).toEqual({
      kind: "stay",
    });
    expect(launcherKey(key({ key: "Enter", ctrlKey: true }), true)).toBeNull();
    expect(launcherKey(key({ key: "Enter" }), true)).toBeNull();
    expect(
      launcherKey(key({ key: "0", code: "Digit0", metaKey: true }), true),
    ).toBeNull();
    expect(
      launcherKey(key({ key: "Enter", metaKey: true, shiftKey: true }), true),
    ).toBeNull();
    expect(
      launcherKey(key({ key: "ArrowUp", metaKey: true, altKey: true }), true),
    ).toBeNull();
  });
});

describe("isLauncherShortcut", () => {
  test("⌥⌘N on a Mac (by its code: ⌥N types a dead key), Ctrl+Alt+N elsewhere", () => {
    expect(
      isLauncherShortcut(
        key({ key: "˜", code: "KeyN", metaKey: true, altKey: true }),
        true,
      ),
    ).toBe(true);
    expect(
      isLauncherShortcut(
        key({ key: "n", code: "KeyN", ctrlKey: true, altKey: true }),
        false,
      ),
    ).toBe(true);
  });
  test("not ⌘N, ⌘⇧N or ⌥N alone (the browser's and the text's)", () => {
    expect(
      isLauncherShortcut(key({ key: "n", code: "KeyN", metaKey: true }), true),
    ).toBe(false);
    expect(
      isLauncherShortcut(
        key({
          key: "N",
          code: "KeyN",
          metaKey: true,
          altKey: true,
          shiftKey: true,
        }),
        true,
      ),
    ).toBe(false);
    expect(
      isLauncherShortcut(key({ key: "˜", code: "KeyN", altKey: true }), true),
    ).toBe(false);
  });
});

describe("drafts", () => {
  test("Esc keeps the text (and the Inbox's room); an empty text keeps nothing; a made thread drops it", () => {
    const inbox = draftKey({ mode: "inbox" });
    const room = draftKey({
      mode: "room",
      room: "aaaaaaaaaaaa",
      title: "Produto",
      run: async () => ({ ok: true }),
      onopen: () => {},
    });
    expect(inbox).not.toBe(room);
    keepDraft(inbox, { text: "Revisar o roteiro", room: "bbbbbbbbbbbb" });
    expect(readDraft(inbox)).toEqual({
      text: "Revisar o roteiro",
      room: "bbbbbbbbbbbb",
    });
    expect(readDraft(room)).toBeUndefined();
    keepDraft(inbox, { text: "   ", room: "bbbbbbbbbbbb" });
    expect(readDraft(inbox)).toBeUndefined();
    keepDraft(room, { text: "Oi", room: "aaaaaaaaaaaa" });
    dropDraft(room);
    expect(readDraft(room)).toBeUndefined();
  });
});
