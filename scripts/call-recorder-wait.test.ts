/** A recorded room's call without its recorder: the warning comes after 45 s, also while people talk. */
import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { createRecorderWait } from "../web/features/call/recorderWait.svelte";

// The browser build of Svelte, as scripts/svelte-modules.ts compiles our rune modules.
const {
  effect_root: effectRoot,
  render_effect: renderEffect,
  flush,
  state,
  get,
  set,
} = await import("svelte/internal/client");

/** A clock that only the test moves. */
let now = 0,
  last = 0,
  jobs = new Map<number, { at: number; run: () => void }>();
function pass(ms: number) {
  const end = now + ms;
  for (;;) {
    const next = [...jobs].sort(([, a], [, b]) => a.at - b.at)[0];
    if (!next || next[1].at > end) break;
    jobs.delete(next[0]);
    now = next[1].at;
    next[1].run();
    flush();
  }
  now = end;
}
beforeEach(() => {
  now = 0;
  jobs = new Map();
  const clock = globalThis as unknown as Record<string, () => unknown>;
  const replace = (name: string, by: unknown) =>
    spyOn(clock, name).mockImplementation(by as () => unknown);
  replace("setTimeout", (run: () => void, ms = 0) => {
    jobs.set(++last, { at: now + ms, run });
    return last;
  });
  replace("clearTimeout", (id: number) => void jobs.delete(id));
});
afterEach(() => void mock.restore());

/** The view of a call, as session.ts gives it: a new object for each change. */
function call(phase = "in") {
  const view = state({ phase, speaking: [] as string[] }),
    recorded = state(false),
    shows: [number, boolean][] = [];
  const now_ = () => get(view) as { phase: string; speaking: string[] };
  const stop = effectRoot(() => {
    const wait = createRecorderWait(
      () => now_().phase === "in" && !(get(recorded) as boolean),
    );
    renderEffect(() => {
      if (shows.at(-1)?.[1] !== wait.over) shows.push([now, wait.over]);
    });
  });
  flush();
  const change = (next: object) => {
    set(view, { ...now_(), ...next });
    flush();
  };
  return {
    /** Each time that the warning came or went: when, and if it shows. */
    shows,
    stop,
    change,
    recorder(here: boolean) {
      set(recorded, here);
      flush();
    },
    /** Another person speaks every 10 s. */
    talk(ms: number) {
      for (let done = 0; done < ms; done += 10_000) {
        pass(10_000);
        change({ speaking: [done % 20_000 ? "ana" : "bia"] });
      }
    },
  };
}

test("the warning comes once, 45 s after the start, while people talk", () => {
  const here = call();
  here.talk(120_000);
  expect(here.shows).toEqual([
    [0, false],
    [45_000, true],
  ]);
  here.stop();
});

test("the warning comes at the same time in silence", () => {
  const here = call();
  pass(44_999);
  expect(here.shows).toHaveLength(1);
  pass(1);
  expect(here.shows.at(-1)).toEqual([45_000, true]);
  here.stop();
});

test("the recorder in time: no warning. It leaves: 45 s again", () => {
  const here = call();
  here.talk(30_000);
  here.recorder(true);
  here.talk(120_000);
  expect(here.shows).toEqual([[0, false]]);
  here.recorder(false);
  here.talk(60_000);
  expect(here.shows.at(-1)).toEqual([195_000, true]);
  // It comes late: the warning goes.
  here.recorder(true);
  expect(here.shows.at(-1)).toEqual([210_000, false]);
  here.stop();
});

test("the wait starts with the call, and ends with it", () => {
  const here = call("joining");
  pass(60_000);
  here.change({ phase: "in" });
  here.talk(40_000);
  expect(here.shows).toEqual([[0, false]]);
  here.change({ phase: "idle" });
  pass(60_000);
  expect(here.shows).toEqual([[0, false]]);
  here.change({ phase: "in" });
  pass(45_000);
  expect(here.shows.at(-1)).toEqual([205_000, true]);
  here.stop();
  expect(jobs.size).toBe(0);
});
