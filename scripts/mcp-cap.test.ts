// The per-person /mcp cap (src/mcpCap.ts): the DO's sliding 60 s window, and isolates that refuse a person for a
// minute once the DO says over, reporting every call.
import { expect, test } from "bun:test";
import { CAP_BATCH, overCap, slide, type Window } from "../src/mcpCap";

test("the window lets 300 calls in 60 s, refuses the 301st, also across a minute boundary", () => {
  let w: Window | undefined;
  let over = false;
  for (let i = 0; i < 300; i++) ({ w, over } = slide(w, 1_000 + i, 1));
  expect(over).toBe(false);
  ({ w, over } = slide(w, 2_000, 1));
  expect(over).toBe(true);
  // Just past the minute the previous burst still counts almost whole.
  ({ w, over } = slide(w, 61_100, 1));
  expect(over).toBe(true);
  expect(w.prev).toBe(301);
  // Two minutes quiet: a fresh window.
  ({ w, over } = slide(w, 300_000, 1));
  expect(over).toBe(false);
  expect(w.prev).toBe(0);
});

test("an isolate asks the DO on every call and refuses for a minute once it says over", async () => {
  const asked: number[] = [];
  let over = false;
  const report = async (n: number) => (asked.push(n), over);
  for (let i = 0; i < CAP_BATCH; i++) expect(await overCap(report, "a@x.com", 1_000)).toBe(false);
  expect(asked).toEqual(Array(CAP_BATCH).fill(1));
  over = true;
  for (let i = 0; i < CAP_BATCH - 1; i++) await overCap(report, "a@x.com", 2_000);
  expect(await overCap(report, "a@x.com", 2_000)).toBe(true);
  expect(await overCap(report, "a@x.com", 30_000)).toBe(true);
  expect(asked.length).toBe(2 * CAP_BATCH);
  over = false;
  expect(await overCap(report, "a@x.com", 63_000)).toBe(false);
  // The DO down: the batch's report fails and the calls go through.
  let threw = 0;
  const down = async () => { threw++; throw new Error("down"); };
  for (let i = 0; i < CAP_BATCH; i++) expect(await overCap(down, "b@x.com", 1)).toBe(false);
  expect(threw).toBe(1);
});
