// A room event that changes nothing of a row does not draw the row again (web/features/chat/timeline/rowNow.svelte.ts).
// And what must still draw it: a change of the room, a change that only the clock makes, and nothing changed in place.
//   bun test scripts/chat-quiet-event.test.ts
import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { reduceRoom } from "../shared/replica/reduce";
import type { RoomEvent, Room } from "../shared/room";
import type { ChatProps } from "../web/app/chatTypes";
import { createChatPresence } from "../web/features/chat/timeline/presence.svelte";
import { createChatRow } from "../web/features/chat/timeline/rowNow.svelte";
import { createChatRows } from "../web/features/chat/timeline/rows.svelte";
import { createCell, watch } from "../web/lib/cell.svelte";

const NOW = new Date(2026, 11, 2, 12).getTime(),
  ME = "ana@example.test",
  BIA = "bia@example.test";
/** To write on any part of it throws: an event that changes the room in place fails the test. */
function frozen<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(frozen);
  }
  return value;
}
const message = (id: number, more: object = {}) => ({
  id,
  thread: "main",
  author: id % 2 ? ME : BIA,
  ts: NOW - 60_000 + id * 1000,
  text: `line ${id}`,
  files: [],
  kind: null,
  ...more,
});
const roomOf = (...messages: object[]) =>
  frozen({
    id: "r1",
    me: ME,
    book: {},
    members: [ME, BIA],
    messages,
    epics: [],
    acks: [],
    files: [],
    typing: {},
  }) as unknown as Room;
const flush = async () => {
  for (let i = 0; i < 4; i++) await Promise.resolve();
};
const stops: (() => void)[] = [];
beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(NOW);
});
afterEach(() => {
  stops.splice(0).forEach((stop) => stop());
  jest.useRealTimers();
});

/** An open chat: what each row says, and how many times each one was drawn. */
async function chat(first: Room) {
  const room = createCell(first),
    drawn = new Map<number, number>();
  const props = () =>
    ({
      room: room.current,
      thread: "main",
      list: room.current.messages,
      actions: {},
    }) as unknown as ChatProps;
  let rowAt!: (id: number) => ReturnType<typeof createChatRow>;
  stops.push(
    watch(
      () => 0,
      () => {
        const rows = createChatRows(props, () => []),
          presence = createChatPresence(props, rows);
        const made = new Map(
          first.messages.map(({ id }) => {
            const at = () => rows.all.findIndex((row) => row.id === id);
            const row = createChatRow(() => ({
              message: rows.all[at()]!,
              before: rows.all[at() - 1],
              next: rows.all[at() + 1],
              view: { rows, presence },
              room: room.current,
            }));
            return [id, row] as const;
          }),
        );
        for (const [id, row] of made)
          stops.push(
            watch(
              () => row.now,
              () => void drawn.set(id, (drawn.get(id) ?? 0) + 1),
            ),
          );
        rowAt = (id) => made.get(id)!;
      },
    ),
  );
  await flush();
  return {
    row: (id: number) => rowAt(id).now,
    /** The rows that one event draws again. */
    async event(...events: object[]) {
      drawn.clear();
      for (const event of events)
        room.set(
          frozen(reduceRoom(room.peek(), frozen(event) as RoomEvent, "r1")!),
        );
      await flush();
      return [...drawn.keys()].sort((a, b) => a - b);
    },
    async pass(ms: number) {
      drawn.clear();
      jest.advanceTimersByTime(ms);
      await flush();
      return [...drawn.keys()];
    },
  };
}

const ack = (msg_id: number, status: string) => ({
  msg_id,
  status,
  email: BIA,
  who: "claude",
  name: "obra",
  kind: "claude",
  agent: "a1",
  agent_id: "a1",
  ts: NOW,
});

test("an event with nothing of a row in it draws no row", async () => {
  const { row, event } = await chat(roomOf(message(1), message(2), message(3)));
  const before = row(2);
  expect(await event({ t: "online", online: [BIA] })).toEqual([]);
  expect(await event({ t: "briefs", briefs: {} })).toEqual([]);
  expect(row(2)).toBe(before);
});

test("an event draws the rows that it changes, and no other", async () => {
  const { row, event } = await chat(
    roomOf(message(1), message(2), message(3), message(4)),
  );
  expect(await event({ t: "typing", id: 2, mode: "smart" })).toEqual([2]);
  expect(row(2).typing).toBe("smart");
  expect(await event({ t: "acks", acks: [ack(4, "doing")] })).toEqual([4]);
  expect(row(4).footer?.statuses[0]?.kind).toBe("doing");
  // Your answer after a message: nothing waits on it any more.
  expect(row(4).answered).toBe(false);
  await event({ t: "msg", m: message(5) });
  expect(row(4).answered).toBe(true);
});

test("no event changes the room in place: a changed message is a new object", async () => {
  const first = roomOf(message(1), message(2), message(3));
  const events = [
    { t: "msgEdit", id: 2, text: "new", edited: NOW },
    { t: "msgCard", id: 2, card: "{}" },
    { t: "closed", id: 2, choices: "{}" },
    { t: "delta", id: 2, text: "more" },
    { t: "reactions", id: 2, reactions: { "👍": [ME] } },
    { t: "moved", id: 2, thread: "t1" },
    { t: "msgEdit", id: 2, deleted: 1 },
  ];
  // `first` and the event are frozen: a write on them throws.
  for (const event of events) {
    const next = reduceRoom(first, frozen(event) as RoomEvent, "r1")!;
    expect(next.messages[1]).not.toBe(first.messages[1]);
    expect(next.messages[0]).toBe(first.messages[0]);
  }
});

test("a reaction is seen in the row's chips, and a second one after it", async () => {
  const { row, event } = await chat(roomOf(message(1), message(2), message(3)));
  await event({ t: "reactions", id: 2, reactions: { "👍": [BIA] } });
  expect(row(2).chipMotion?.get("👍")).toMatchObject({ pop: true });
  await event({ t: "reactions", id: 2, reactions: { "👍": [BIA, ME] } });
  expect(row(2).chipMotion?.get("👍")).toMatchObject({ from: 1, up: true });
});

test("what only the clock changes comes with no event", async () => {
  const { row, event, pass } = await chat(
    roomOf(message(1), message(2), message(3)),
  );
  await event({ t: "acks", acks: [ack(3, "doing")] });
  expect(row(3).footer?.statuses[0]?.kind).toBe("doing");
  // An agent with no sign for 20 minutes does not work any more.
  await pass(21 * 60_000);
  expect(row(3).footer?.statuses.some(({ kind }) => kind === "doing")).not.toBe(
    true,
  );
});
