// The room that a browser test keeps from the socket's events (web/app/roomStore.ts). The same steps passed when it was
// a Svelte store.
//   bun test scripts/room-copy.test.ts
import { expect, test } from "bun:test";
import type { RoomEvent } from "../shared/room";
import { createRoomStore, reduceRoom } from "../web/app/roomStore";

test("an event gives the reducer's room, which the next read has too", () => {
  const room = createRoomStore();
  expect(room.get()).toBeNull();
  const state = {
    t: "state",
    me: "ana@example.test",
    messages: [],
    epics: [],
  } as unknown as RoomEvent;
  const whole = room.apply(state, "r");
  expect(whole?.me).toBe("ana@example.test");
  expect(room.get()).toBe(whole);
  expect(whole).toEqual(reduceRoom(null, state, "r"));
  const unknown = { t: "nothing" } as unknown as RoomEvent;
  expect(room.apply(unknown, "r")).toBe(room.get());
});
