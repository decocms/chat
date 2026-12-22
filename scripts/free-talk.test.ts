import { expect, test } from "bun:test";
import {
  FREE_TALK_BUDGET,
  freeTalkOn,
  type FreeTalk,
} from "../shared/freeTalk";

const free: FreeTalk = { from: 0, until: 30 * 60_000, by: "a@x.com" };

test("free discussion lifts the pause only inside its window and budget", () => {
  expect(freeTalkOn(null, 1, 0)).toBe(false);
  expect(freeTalkOn(free, 10 * 60_000, 0)).toBe(true);
  expect(freeTalkOn(free, 10 * 60_000, FREE_TALK_BUDGET - 1)).toBe(true);
  // The hard cap: the budget spent ends it early, so it can't loop forever.
  expect(freeTalkOn(free, 10 * 60_000, FREE_TALK_BUDGET)).toBe(false);
  // The window over ends it too.
  expect(freeTalkOn(free, free.until, 0)).toBe(false);
});
