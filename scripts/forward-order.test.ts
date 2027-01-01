// "Encaminhar" (web/features/forward/selection.ts): what each step says to who is called in it (the clipboard, the room)
// and what the next line reads. The same steps passed when the selection was a Svelte store.
//   bun test scripts/forward-order.test.ts
import { afterEach, expect, test } from "bun:test";
import { get } from "svelte/store";
import type { ChatMessage } from "../web/app/chatTypes";
import {
  clickForward,
  copyForward,
  forwardPicking,
  forwardSelection,
  startForward,
  stopForward,
} from "../web/features/forward/selection";

const picks = () => get(forwardSelection);
const picking = () => get(forwardPicking);

const list = [1, 2, 3, 4].map(
  (id) => ({ id, thread: "main", text: `m${id}` }) as unknown as ChatMessage,
);
const ids = () => picks()?.ids ?? null;
afterEach(stopForward);

test("each click is there on the next line, and a click that picks nothing keeps the same selection", () => {
  startForward(list[1]!, "r");
  expect(ids()).toEqual([2]);
  clickForward(list, 4, true);
  expect(ids()).toEqual([2, 3, 4]);
  expect(picks()?.ranged).toBe(true);
  const before = picks();
  clickForward(list, 99, false);
  expect(picks()).toBe(before);
  // The message left the loaded window: its text stays.
  clickForward(list.slice(2), 3, false);
  expect(ids()).toEqual([2, 4]);
  expect(picks()?.messages[2]).toBe(list[1]);
  expect(picks()?.messages[3]).toBeUndefined();
});

test("a click with no selection mode starts nothing", () => {
  clickForward(list, 1, false);
  expect(picks()).toBeNull();
});

test("copy: the selection is there for the clipboard and for the room, and ends after both", async () => {
  const log: unknown[] = [];
  startForward(list[0]!, "r");
  clickForward(list, 2, false);
  forwardPicking.set(true);
  const done = await copyForward(
    {
      text: (messages) => messages.map(({ text }) => text).join("+"),
      copied: (messages, ranged) =>
        log.push(["room", messages.length, ranged, ids()]),
    },
    async (text) => void log.push(["clipboard", text, ids()]),
  );
  log.push([done, picks(), picking()]);
  expect(log).toEqual([
    ["clipboard", "m1+m2", [1, 2]],
    ["room", 2, false, [1, 2]],
    [true, null, false],
  ]);
});

test("copy: a refusal keeps the selection, and a selection of another thread made meanwhile stays", async () => {
  const port = { text: () => "x", copied() {} };
  startForward(list[0]!, "r");
  const before = picks();
  const refused = await copyForward(port, () => Promise.reject(Error("no")));
  expect([refused, picks() === before]).toEqual([false, true]);
  let written!: () => void;
  const copy = copyForward(port, () => new Promise((done) => (written = done)));
  startForward(list[2]!, "other");
  written();
  expect(await copy).toBe(true);
  expect(picks()).toMatchObject({ room: "other", ids: [3] });
});
