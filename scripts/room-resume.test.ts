import { describe, expect, test } from "bun:test";
import {
  createRoomVisits,
  resumableThread,
  resumeConversation,
  resumeRoomThread,
} from "../web/features/navigation/recent";

// On a computer a room reopens the thread you left there and the rail's cube reopens the DM you had open (Viktor,
// 2026-12-21). A phone keeps the threads list and the smart Inbox (#1514, #1522).
function memoryStorage() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
}

describe("resumableThread", () => {
  test("main, the call chat and suggestions are not reopened", () => {
    expect(resumableThread("main")).toBeNull();
    expect(resumableThread("call")).toBeNull();
    expect(resumableThread("pre:0")).toBeNull();
    expect(resumableThread(null)).toBeNull();
    expect(resumableThread("e1")).toBe("e1");
  });
});

describe("resumeRoomThread", () => {
  const computer = { phone: false, openRoomId: "other", last: "e1" };
  test("a computer reopens the thread you left", () => {
    expect(resumeRoomThread({ roomId: "r1" }, computer)).toEqual({
      roomId: "r1",
      thread: "e1",
    });
  });
  test("a phone keeps the threads list", () => {
    expect(
      resumeRoomThread({ roomId: "r1" }, { ...computer, phone: true }),
    ).toBeNull();
  });
  test("a target that names a place goes there", () => {
    for (const target of [
      { roomId: "r1", thread: "main" },
      { roomId: "r1", messageId: 4 },
      { roomId: "r1", fileId: "f" },
      { roomId: "r1", document: true },
      { roomId: "r1", app: { connection: "room" } },
      { roomId: "r1", threads: true },
      { roomId: "r1", inbox: true },
    ])
      expect(resumeRoomThread(target, computer)).toBeNull();
  });
  test("the room already open and a room left on main open as before", () => {
    expect(
      resumeRoomThread({ roomId: "r1" }, { ...computer, openRoomId: "r1" }),
    ).toBeNull();
    expect(
      resumeRoomThread({ roomId: "r1" }, { ...computer, last: "main" }),
    ).toBeNull();
    expect(
      resumeRoomThread({ roomId: "r1" }, { ...computer, last: null }),
    ).toBeNull();
  });
});

describe("resumeConversation", () => {
  const computer = {
    phone: false,
    inConversation: false,
    exists: (id: string) => id.startsWith("dm"),
  };
  test("a computer out of the DMs reopens the DM and its thread", () => {
    expect(
      resumeConversation({ roomId: "dm1", thread: "e2" }, computer),
    ).toEqual({ roomId: "dm1", thread: "e2" });
    expect(
      resumeConversation({ roomId: "dm1", thread: "main" }, computer),
    ).toEqual({ roomId: "dm1" });
  });
  test("the smart Inbox as before: a phone, in the DMs, no DM, a DM that is gone", () => {
    const last = { roomId: "dm1", thread: "main" };
    expect(resumeConversation(last, { ...computer, phone: true })).toBeNull();
    expect(
      resumeConversation(last, { ...computer, inConversation: true }),
    ).toBeNull();
    expect(resumeConversation(null, computer)).toBeNull();
    expect(
      resumeConversation({ roomId: "si1", thread: "main" }, computer),
    ).toBeNull();
  });
});

describe("createRoomVisits", () => {
  test("keeps the last thread of each room and the last conversation, per account", () => {
    const storage = memoryStorage();
    const visits = createRoomVisits(storage, () => 1);
    visits.enter("a@x", "r1", "e1");
    visits.enter("a@x", "r1", "call");
    expect(visits.last("a@x", "r1")).toBe("e1");
    visits.enter("a@x", "r1", "main");
    expect(visits.last("a@x", "r1")).toBeNull();
    visits.enterConversation("a@x", "dm1", "e3");
    visits.enterConversation("a@x", "dm1", "call");
    expect(visits.lastConversation("a@x")).toEqual({
      roomId: "dm1",
      thread: "e3",
    });
    expect(visits.lastConversation("b@x")).toBeNull();
    // A new tab reads it from device storage.
    expect(createRoomVisits(storage).lastConversation("a@x")).toEqual({
      roomId: "dm1",
      thread: "e3",
    });
  });
});
