// The phone bar's numbers are the state module's one count (shared/state/select.ts `badge`; Gimenes, df22340d msgs
// 3748 and 3798): Threads, Salas and DMs each count their own conversations, and Inbox ("all") sums them.
import { describe, expect, test } from "bun:test";
import { facts, type NeedsYouCounts } from "../shared/state/facts";
import { badge } from "../shared/state/select";
import type { MeBook, Scope } from "../shared/state/types";
import type { MeResult } from "../shared/schemas";

const dm = `dm${"1".repeat(20)}`;
const inbox = `si${"2".repeat(20)}`;
const group = "eeeeeeeeeeee";
const room = "aaaaaaaaaaaa";

const book = (id: string, fields: Partial<MeBook> = {}) =>
  ({
    id,
    title: id,
    read_id: 0,
    last_human_id: 0,
    last_agent_id: 0,
    ...fields,
  }) as MeBook;
const tabs = (counts: NeedsYouCounts, waits: MeResult["waits"] = []) => {
  const drawn = facts({
    account: "ana@example.test",
    me: {
      email: "ana@example.test",
      books: [
        book(room),
        book("bbbbbbbbbbbb"),
        book(dm, { dm: 1 }),
        book(group, { group: 1 }),
        book(inbox),
      ],
      waits,
      counts,
    } as unknown as MeResult,
    threads: new Map(),
    room: null,
    online: {},
    dismissed: new Map(),
  });
  const of = (scope: Scope) => badge(drawn, scope);
  return {
    inbox: of("all"),
    threads: of("threads"),
    rooms: of("rooms"),
    dms: of("dms"),
  };
};

describe("the phone bar's tabs (badge)", () => {
  test("nothing unread", () => {
    expect(tabs({})).toEqual({ inbox: 0, threads: 0, rooms: 0, dms: 0 });
  });
  test("each tab counts its own conversations, and Inbox sums them", () => {
    expect(
      tabs({
        [room]: { main: 1, t0000001: 1, t0000002: 1 },
        bbbbbbbbbbbb: { main: 1 },
        [dm]: { main: 1, t0000003: 1 },
        [group]: { main: 1 },
      }),
    ).toEqual({ threads: 3, rooms: 2, dms: 2, inbox: 7 });
  });
  test("the smart Inbox is in no tab: its main is no row of Salas or DMs, its threads no row of the Inbox", () => {
    expect(tabs({ [inbox]: { main: 1, t0000004: 1 } })).toEqual({
      threads: 0,
      rooms: 0,
      dms: 0,
      inbox: 0,
    });
  });
  test("a dismissed thread is in no tab, as the Inbox does not list it", () => {
    const wait = {
      book_id: room,
      room,
      ref: "ut0000001",
      thread: "t0000001",
      topic: null,
      author: "bia@example.test",
      author_name: "Bia",
      text: "oi",
      ts: 1,
      thread_dismissed: 1 as const,
    };
    expect(tabs({ [room]: { t0000001: 1 } }, [wait])).toMatchObject({
      threads: 0,
      inbox: 0,
    });
  });
  test("a read room leaves Salas and Inbox", () => {
    expect(tabs({ [room]: { main: 1 }, [dm]: { main: 1 } })).toMatchObject({
      rooms: 1,
      inbox: 2,
    });
    expect(tabs({ [dm]: { main: 1 } })).toMatchObject({ rooms: 0, inbox: 1 });
  });
});
