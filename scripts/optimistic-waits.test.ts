// Optimistic waits (web/features/waits/optimistic.ts): what waits on you goes at once when you act on it, an /api/me
// read that began after the server's ok settles it, a refusal brings it back, and a wait that came later stays.
import { expect, test } from "bun:test";
import { get } from "svelte/store";
import {
  createOptimisticWaits,
  WAITS_CONFIRM_MS,
  type WaitsClock,
} from "../web/features/waits/optimistic";
import type { MeResult } from "../shared/schemas";

type Wait = MeResult["waits"][number];
const wait = (book_id: string, ref: string, thread = "main") =>
  ({ book_id, ref, thread }) as unknown as Wait;
function harness(initial: Wait[]) {
  const jobs = new Map<number, () => void>();
  let next = 0;
  const clock: WaitsClock = {
    schedule: (fn) => {
      jobs.set(++next, fn);
      return next;
    },
    cancel: (handle) => void jobs.delete(handle as number),
  };
  const overlay = createOptimisticWaits(clock);
  let server = initial;
  overlay.source(() => server);
  return {
    overlay,
    shown: () => overlay.apply(server).map((one) => one.ref),
    setServer: (waits: Wait[]) => (server = waits),
    runTimers: () => {
      for (const [id, fn] of [...jobs]) {
        jobs.delete(id);
        fn();
      }
    },
  };
}

test("a hide takes the matching waits out at once and a refusal brings them back", () => {
  const h = harness([wait("r1", "m5"), wait("r1", "m6"), wait("r2", "m7")]);
  const before = get(h.overlay);
  const handle = h.overlay.hide((one) => one.book_id === "r1");
  expect(get(h.overlay)).toBeGreaterThan(before);
  expect(h.shown()).toEqual(["m7"]);
  handle.rollback();
  expect(h.shown()).toEqual(["m5", "m6", "m7"]);
});

test("an answered hide stays over a stale read and ends with a read that began after the answer", () => {
  const h = harness([wait("r1", "m5")]);
  const stale = h.overlay.mark();
  const handle = h.overlay.hide((one) => one.ref === "m5");
  handle.confirm();
  h.overlay.settle(stale - 1);
  expect(h.shown()).toEqual([]);
  const fresh = h.overlay.mark();
  // The server still has it (it did not clear it after all): its copy wins.
  h.overlay.settle(fresh);
  expect(h.shown()).toEqual(["m5"]);
});

test("an answered hide ends after WAITS_CONFIRM_MS without a read", () => {
  const h = harness([wait("r1", "m5")]);
  h.overlay.hide(() => true).confirm();
  expect(h.shown()).toEqual([]);
  expect(WAITS_CONFIRM_MS).toBeGreaterThan(0);
  h.runTimers();
  expect(h.shown()).toEqual(["m5"]);
});

test("a wait that comes after the hide is not hidden", () => {
  const h = harness([wait("r1", "m5")]);
  h.overlay.hide((one) => one.book_id === "r1");
  h.setServer([wait("r1", "m5"), wait("r1", "m9")]);
  expect(h.shown()).toEqual(["m9"]);
});

test("a rollback after confirm does nothing; nothing matching gives a no-op handle", () => {
  const h = harness([wait("r1", "m5")]);
  const handle = h.overlay.hide(() => true);
  handle.confirm();
  handle.rollback();
  expect(h.shown()).toEqual([]);
  const none = h.overlay.hide(() => false);
  none.rollback();
  expect(h.shown()).toEqual([]);
});
