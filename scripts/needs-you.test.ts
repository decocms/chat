// The phone bar's numbers come from one count (shared/state/facts.ts tabNeedsYou; Gimenes, df22340d msgs 3748 and 3798).
import { describe, expect, test } from "bun:test";
import { tabNeedsYou, type NeedsYouCounts } from "../shared/state/facts";

const dm = `dm${"1".repeat(20)}`;
const inbox = `si${"2".repeat(20)}`;
const group = "eeeeeeeeeeee";
const room = "aaaaaaaaaaaa";
const conversation = (id: string) => id === dm || id === group;

describe("tabNeedsYou", () => {
  test("nothing unread", () => {
    expect(tabNeedsYou({}, conversation)).toEqual({
      inbox: 0,
      threads: 0,
      rooms: 0,
      dms: 0,
    });
  });
  test("each tab counts its own conversations, and Inbox sums them", () => {
    const counts: NeedsYouCounts = {
      [room]: { main: 1, t0000001: 1, t0000002: 1 },
      bbbbbbbbbbbb: { main: 1 },
      [dm]: { main: 1, t0000003: 1 },
      [group]: { main: 1 },
    };
    expect(tabNeedsYou(counts, conversation)).toEqual({
      threads: 3,
      rooms: 2,
      dms: 2,
      inbox: 7,
    });
  });
  test("the smart Inbox's main is in no tab; its threads are Threads", () => {
    expect(
      tabNeedsYou({ [inbox]: { main: 1, t0000004: 1 } }, conversation),
    ).toEqual({ threads: 1, rooms: 0, dms: 0, inbox: 1 });
  });
  test("a read room leaves Salas and Inbox", () => {
    const before: NeedsYouCounts = { [room]: { main: 1 }, [dm]: { main: 1 } };
    const after: NeedsYouCounts = { [dm]: { main: 1 } };
    expect(tabNeedsYou(before, conversation)).toMatchObject({
      rooms: 1,
      inbox: 2,
    });
    expect(tabNeedsYou(after, conversation)).toMatchObject({
      rooms: 0,
      inbox: 1,
    });
  });
});
