/** The state cell of the sessions (web/lib/cell.svelte.ts), and the preload that lets a unit test import runes. */
import { expect, test } from "bun:test";
import { createCell } from "../web/lib/cell.svelte";

test("a cell gives the value that its session wrote last", () => {
  const first = { open: false, count: 1 };
  const cell = createCell(first);
  expect(cell.current).toBe(first);
  cell.update((value) => ({ ...value, count: value.count + 1 }));
  expect(cell.current).toEqual({ open: false, count: 2 });
  expect(cell.peek()).toBe(cell.current);
  const last = { open: true, count: 9 };
  cell.set(last);
  expect(cell.peek()).toBe(last);
});
