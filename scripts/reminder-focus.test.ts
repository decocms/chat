// Which row takes the focus when one leaves Lembretes. scripts/reminder-focus-browser.ts is the same in a real browser.
import { expect, test } from "bun:test";
import { neighborRow } from "../web/features/reminders/rowFocus.svelte";

const order = ["a", "b", "c", "d"];
const without =
  (...gone: string[]) =>
  (id: string) =>
    !gone.includes(id);

test("the next row takes the focus", () => {
  expect(neighborRow(order, "b", without("b"))).toBe("c");
});
test("the last row gives it to the previous one", () => {
  expect(neighborRow(order, "d", without("d"))).toBe("c");
});
test("a row that leaves too is skipped", () => {
  expect(neighborRow(order, "b", without("b", "c"))).toBe("d");
  expect(neighborRow(order, "c", without("b", "c", "d"))).toBe("a");
});
test("the only row has no neighbor", () => {
  expect(neighborRow(["a"], "a", without("a"))).toBeUndefined();
  expect(neighborRow(order, "a", () => false)).toBeUndefined();
});
