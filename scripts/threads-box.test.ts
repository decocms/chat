// ◫ beside the Inbox's list (Pamela, deco.chat thread a2bc8406): the shell's list box closes and opens with the same
// choice as a room's threads box (`vb.threadsClosed`).
//   bun test scripts/threads-box.test.ts
import { expect, test } from "bun:test";
import { get } from "svelte/store";
import { THREADS_CLOSED_KEY } from "../web/features/room-layout/model";
import {
  createThreadsBox,
  isThreadsBoxShortcut,
} from "../web/features/room-layout/threadsBox";

function storage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
}

test("open the first time; ◫ closes it, opens it and keeps the choice", () => {
  const kept = storage();
  const box = createThreadsBox(() => kept);
  expect(get(box)).toBe(false);
  box.toggle();
  expect(get(box)).toBe(true);
  expect(kept.values.get(THREADS_CLOSED_KEY)).toBe("1");
  expect(get(createThreadsBox(() => kept))).toBe(true);
  box.toggle();
  expect(kept.values.get(THREADS_CLOSED_KEY)).toBe("0");
});

test("back in the Inbox, it is as the last room left it", () => {
  const kept = storage();
  const box = createThreadsBox(() => kept);
  kept.setItem(THREADS_CLOSED_KEY, "1");
  expect(get(box)).toBe(false);
  box.sync();
  expect(get(box)).toBe(true);
});

test("with no storage it still opens and closes", () => {
  const box = createThreadsBox(() => {
    throw new Error("blocked");
  });
  box.toggle();
  expect(get(box)).toBe(true);
});

test("⌘\\ and Ctrl+\\, with no other modifier", () => {
  const key = (extra: Partial<KeyboardEvent>) =>
    isThreadsBoxShortcut({
      key: "\\",
      metaKey: false,
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
      ...extra,
    });
  expect(key({ metaKey: true })).toBe(true);
  expect(key({ ctrlKey: true })).toBe(true);
  expect(key({})).toBe(false);
  expect(key({ metaKey: true, shiftKey: true })).toBe(false);
  expect(key({ metaKey: true, key: "/" })).toBe(false);
});
