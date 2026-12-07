// A listen waits for a hub that went away (an app update replaces it) instead of exiting 75 (cli/hubGrace.ts).
import { expect, test } from "bun:test";
import { HUB_GRACE_MS, hubMissing } from "../cli/hubGrace";

test("a listen waits for a missing hub for HUB_GRACE_MS from the first miss, then exits 75 as before", () => {
  const t0 = 1_000_000;
  // The first miss: wait, and remember when it started.
  expect(hubMissing(0, t0, HUB_GRACE_MS)).toEqual({ action: "wait", since: t0 });
  // An app update: setup.sh stops the app with its hub, swaps the bundle and opens it again (often 10-30 s).
  expect(hubMissing(t0, t0 + 30_000, HUB_GRACE_MS)).toEqual({ action: "wait", since: t0 });
  expect(hubMissing(t0, t0 + HUB_GRACE_MS - 1, HUB_GRACE_MS).action).toBe("wait");
  // A hub that never comes back needs a person: exit 75 with the hint.
  expect(hubMissing(t0, t0 + HUB_GRACE_MS, HUB_GRACE_MS)).toEqual({ action: "exit", since: t0 });
});

test("a one-shot command (no grace) exits 75 at once, as before", () => {
  expect(hubMissing(0, 5, 0)).toEqual({ action: "exit", since: 5 });
});

test("the grace covers an app update: at least two minutes", () => {
  expect(HUB_GRACE_MS).toBeGreaterThanOrEqual(2 * 60_000);
});
