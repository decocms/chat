// The names of the days in a chat around midnight (web/features/chat/timeline): the clock that names them follows each
// update of the room, and with no update it goes on by itself.
//   bun test scripts/chat-day-clock.test.ts
import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import type { Message, Room } from "../shared/room";
import type { ChatProps } from "../web/app/chatTypes";
import { dayLabel } from "../web/features/chat/model";
import { createChatPresence } from "../web/features/chat/timeline/presence.svelte";
import type { ChatRows } from "../web/features/chat/timeline/rows.svelte";
import { createCell, watch } from "../web/lib/cell.svelte";

const MIDNIGHT = new Date(2026, 11, 2).getTime(),
  SECOND = 1000;
const roomOf = (...times: number[]) =>
  ({
    id: "r1",
    me: "ana@example.test",
    epics: [],
    acks: [],
    messages: times.map((ts, i) => ({ id: i + 1, ts, thread: "main" })),
  }) as unknown as Room;
const flush = async () => {
  for (let i = 0; i < 4; i++) await Promise.resolve();
};
const stops: (() => void)[] = [];
beforeEach(() => void jest.useFakeTimers());
afterEach(() => {
  stops.splice(0).forEach((stop) => stop());
  jest.useRealTimers();
});

/** An open chat, and the name of each of its messages' days. */
async function chat(at: number, first: Room) {
  jest.setSystemTime(at);
  const room = createCell(first);
  let presence!: ReturnType<typeof createChatPresence>;
  const props = () =>
    ({ room: room.current, thread: "main", list: [] }) as unknown as ChatProps;
  const rows = { all: [] as Message[], replies: new Map() };
  stops.push(
    watch(
      () => 0,
      () => {
        presence = createChatPresence(props, rows as unknown as ChatRows);
      },
    ),
  );
  await flush();
  const days = () =>
    room
      .peek()
      .messages.map(({ ts }) =>
        dayLabel(ts, Math.max(presence.now, ts), "pt-BR", (text) => text),
      );
  return { room, days };
}

test("a message right after midnight names the days again, before the clock ticks", async () => {
  const before = MIDNIGHT - 2 * 3600 * SECOND;
  const { room, days } = await chat(MIDNIGHT - 20 * SECOND, roomOf(before));
  expect(days()).toEqual(["Hoje"]);
  jest.setSystemTime(MIDNIGHT + 5 * SECOND);
  room.set(roomOf(before, MIDNIGHT + 4 * SECOND));
  await flush();
  expect(days()).toEqual(["Ontem", "Hoje"]);
});

test("the first message of an empty chat, from just before midnight, is of yesterday", async () => {
  const { room, days } = await chat(MIDNIGHT - 20 * SECOND, roomOf());
  jest.setSystemTime(MIDNIGHT + 5 * SECOND);
  room.set(roomOf(MIDNIGHT - SECOND));
  await flush();
  expect(days()).toEqual(["Ontem"]);
});

test("with no update, the clock names the days again by itself", async () => {
  const { days } = await chat(
    MIDNIGHT - 20 * SECOND,
    roomOf(MIDNIGHT - 3600e3),
  );
  expect(days()).toEqual(["Hoje"]);
  jest.advanceTimersByTime(30 * SECOND);
  await flush();
  expect(days()).toEqual(["Ontem"]);
});
