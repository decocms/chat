// The per-person /mcp cap (src/mcpCap.ts): the DO's sliding 60 s window, and isolates that refuse a person for a
// minute once the DO says over, reporting every 5 calls.
import { expect, test } from "bun:test";
import { CAP_BATCH, overCap, slide, type Window } from "../src/mcpCap";

test("the window lets 300 calls in 60 s, refuses the 301st, also across a minute boundary", () => {
  let w: Window | undefined;
  let over = false;
  for (let i = 0; i < 300; i++) ({ w, over } = slide(w, 1_000 + i, 1));
  expect(over).toBe(false);
  expect(slide(w, 2_000, 1).over).toBe(true);
  expect(slide(w, 61_100, 1).over).toBe(true);
  expect(slide(w, 300_000, 1).over).toBe(false);
});

test("an isolate asks the DO every 5 calls and refuses for a minute once it says over", async () => {
  const asked: number[] = [];
  let over = false;
  const report = async (n: number) => (asked.push(n), over);
  for (let i = 0; i < CAP_BATCH; i++) expect(await overCap(report, "a@x.com", 1_000)).toBe(false);
  expect(asked).toEqual([5]);
  over = true;
  for (let i = 0; i < CAP_BATCH - 1; i++) await overCap(report, "a@x.com", 2_000);
  expect(await overCap(report, "a@x.com", 2_000)).toBe(true);
  expect(await overCap(report, "a@x.com", 30_000)).toBe(true);
  expect(asked).toEqual([5, 5]);
  over = false;
  expect(await overCap(report, "a@x.com", 63_000)).toBe(false);
  expect(await overCap(async () => { throw new Error("down"); }, "b@x.com", 1)).toBe(false);
});
