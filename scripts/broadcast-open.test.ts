// Opening "Novo comunicado" (web/features/broadcasts/composer.ts): the room of a room's menu is there before the dialog
// opens, and a later opening with no room does not find the old one. The same steps passed on Svelte stores.
//   bun test scripts/broadcast-open.test.ts
import { afterEach, expect, test } from "bun:test";
import { get } from "svelte/store";
import {
  broadcastComposerOpen,
  broadcastComposerRoom,
  openBroadcastComposer,
} from "../web/features/broadcasts/composer";
import type { BroadcastRoom } from "../web/features/broadcasts/model";

const now = () => [get(broadcastComposerOpen), get(broadcastComposerRoom)];
const room = { id: "r", title: "Sala" } as unknown as BroadcastRoom;
afterEach(() => {
  broadcastComposerOpen.set(false);
  broadcastComposerRoom.set(null);
});

test("the room is there when the dialog opens, and the next opening starts without it", () => {
  expect(now()).toEqual([false, null]);
  openBroadcastComposer(room);
  expect(now()).toEqual([true, room]);
  broadcastComposerOpen.set(false);
  expect(now()).toEqual([false, room]);
  openBroadcastComposer();
  expect(now()).toEqual([true, null]);
});
