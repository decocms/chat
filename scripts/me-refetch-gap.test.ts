// /api/me after "me" pokes (web/features/state/account.ts): a burst of pokes is one read, and the next read waits
// ME_GAP_MS after an answer instead of starting at once (D1 incident of 2026-12-21: every poke of a busy room was a
// new uncached `meFor` run per tab).
import { describe, expect, test } from "bun:test";
import {
  createPersonalSession,
  ME_GAP_MS,
} from "../web/features/state/account";
import { createOptimisticWaits } from "../web/features/waits/optimistic";
import type { HomeApi } from "../web/features/home/api";
import type { MeResult } from "../shared/schemas";
import type { ClientClock } from "../web/lib/client/clock";

const answer = {
  email: "ana@example.test",
  name: "Ana",
  books: [],
  waits: [],
  counts: {},
  v: "test",
} as unknown as MeResult;

/** A clock whose timers run only when the test says so. */
function fakeClock() {
  const timers = new Map<number, { at: number; fn: () => void }>();
  let now = 0,
    next = 0;
  const clock: ClientClock = {
    schedule(fn, ms) {
      timers.set(++next, { at: now + ms, fn });
      return next;
    },
    cancel(handle) {
      timers.delete(handle as number);
    },
  };
  return {
    clock,
    async advance(ms: number) {
      const end = now + ms;
      for (;;) {
        const due = [...timers]
          .filter(([, t]) => t.at <= end)
          .sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        now = due[1].at;
        due[1].fn();
        // Let the read's promise settle before the next timer.
        for (let i = 0; i < 5; i++) await Promise.resolve();
      }
      now = end;
    },
  };
}

function session() {
  const { clock, advance } = fakeClock();
  let reads = 0;
  const api = {
    me: async () => {
      reads++;
      return answer;
    },
  } as unknown as HomeApi;
  const personal = createPersonalSession(api, {
    clock,
    waits: createOptimisticWaits(clock),
  });
  return { personal, advance, reads: () => reads };
}

describe("/api/me after pokes", () => {
  test("pokes within a moment are one read", async () => {
    const { personal, advance, reads } = session();
    for (let i = 0; i < 10; i++) personal.observe({ kind: "account" });
    await advance(600);
    expect(reads()).toBe(1);
    personal.dispose();
  });

  test("a stream of pokes reads at most once per ME_GAP_MS", async () => {
    const { personal, advance, reads } = session();
    await personal.refresh();
    expect(reads()).toBe(1);
    // A busy room: a poke every 100 ms for 6 s.
    for (let t = 0; t < 6_000; t += 100) {
      personal.observe({ kind: "account" });
      await advance(100);
    }
    await advance(ME_GAP_MS);
    // One per gap (6 s / 1.5 s = 4) and the last one after the stream; before, one per answer (~60 here).
    expect(reads() - 1).toBeLessThanOrEqual(Math.ceil(6_000 / ME_GAP_MS) + 1);
    expect(reads() - 1).toBeGreaterThanOrEqual(3);
    personal.dispose();
  });

  test("a poke during the gap is not lost: it reads when the gap ends", async () => {
    const { personal, advance, reads } = session();
    await personal.refresh();
    personal.observe({ kind: "account" });
    await advance(ME_GAP_MS - 1);
    expect(reads()).toBe(1);
    await advance(1);
    expect(reads()).toBe(2);
    // Nothing more without a poke.
    await advance(10 * ME_GAP_MS);
    expect(reads()).toBe(2);
    personal.dispose();
  });

  test("an explicit refresh does not wait for the gap", async () => {
    const { personal, reads } = session();
    await personal.refresh();
    await personal.refresh();
    expect(reads()).toBe(2);
    personal.dispose();
  });
});

test("the next answer: not the one in memory, and the one in memory when none comes", async () => {
  const { personal, advance } = session();
  await personal.refresh();
  const seen: string[] = [];
  void personal.nextAnswer(15_000).then(() => seen.push("answer"));
  await advance(9_000);
  expect(seen).toEqual([]);
  // The read that a reconnect starts after a random 0-10 s.
  personal.invalidate();
  await advance(600);
  expect(seen).toEqual(["answer"]);
  const last = personal.nextAnswer(15_000);
  await advance(15_000);
  expect((await last)?.email).toBe("ana@example.test");
  personal.dispose();
});
