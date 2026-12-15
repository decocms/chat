import { expect, test } from "bun:test";
import { anchorOf, holdOpen } from "../web/features/application/holdOpen";

const key = (s: string) => s;

test("the open conversation keeps its place when the list re-sorts; the others follow the new order (Gimenes #12846)", () => {
  const drawn = ["a", "b", "c", "d"];
  const anchor = anchorOf(drawn, key, "c");
  expect(anchor).toEqual({ key: "c", index: 2 });
  // New activity in c would put it on top; it stays third while open.
  expect(holdOpen(["c", "a", "b", "d"], key, anchor)).toEqual([
    "a",
    "b",
    "c",
    "d",
  ]);
  // Another one moves (unread first): the open one stays at index 2.
  expect(holdOpen(["d", "c", "a", "b"], key, anchor)).toEqual([
    "d",
    "a",
    "c",
    "b",
  ]);
  // Nothing open, or the open one gone: the order as sorted.
  expect(holdOpen(["c", "a"], key, null)).toEqual(["c", "a"]);
  expect(holdOpen(["a", "b"], key, anchor)).toEqual(["a", "b"]);
  // An index past the end: last.
  expect(holdOpen(["c", "a"], key, { key: "c", index: 5 })).toEqual(["a", "c"]);
  expect(anchorOf(drawn, key, "z")).toBe(null);
  expect(anchorOf(drawn, key, null)).toBe(null);
});
