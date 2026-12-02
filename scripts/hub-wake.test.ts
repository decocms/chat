// The CLI hub's wake bookkeeping (cli/hubWake.ts): a new message's poke may name the agents it is for (`to`); a
// listener that said which agent it is wakes only for its own pokes and the room's untargeted ones, and one that did
// not (an older CLI, or a listener of all rooms) wakes for every poke of its room, as before.
import { expect, test } from "bun:test";
import { hubWake } from "../cli/hubWake";

const A = `a_${"a".repeat(32)}`,
  B = `a_${"b".repeat(32)}`;

function waiting(w: ReturnType<typeof hubWake>, book: string, self?: string) {
  const out = { woke: false };
  w.waiters.add({ book, self, done: () => (out.woke = true) });
  return out;
}

test("a targeted poke wakes only its agent's listener, the room's anonymous listeners and the all-rooms ones", () => {
  const w = hubWake();
  const a = waiting(w, "r1", A),
    b = waiting(w, "r1", B),
    anon = waiting(w, "r1"),
    all = waiting(w, "*", A),
    other = waiting(w, "r2", A);
  w.bump("r1", [A]);
  expect([a.woke, b.woke, anon.woke, all.woke, other.woke]).toEqual([true, false, true, true, false]);
});

test("an untargeted poke (older server, ambiguous address) wakes every listener of the room", () => {
  const w = hubWake();
  const a = waiting(w, "r1", A),
    b = waiting(w, "r1", B);
  w.bump("r1");
  expect([a.woke, b.woke]).toEqual([true, true]);
});

test("to: [] wakes none of the room's identified listeners", () => {
  const w = hubWake();
  const a = waiting(w, "r1", A),
    anon = waiting(w, "r1");
  w.bump("r1", []);
  expect([a.woke, anon.woke]).toEqual([false, true]);
});

test("seen: a listener that was busy when the poke came catches it on its next wait only when it was for it", () => {
  const w = hubWake();
  const since = w.gen;
  w.bump("r1", [A]);
  expect(w.seen("r1", A)).toBeGreaterThan(since);
  expect(w.seen("r1", B)).toBe(0);
  expect(w.seen("r1")).toBeGreaterThan(since);
  w.bump("r1");
  expect(w.seen("r1", B)).toBe(w.gen);
  // A reconnect (no book): everyone checks once.
  const g = w.gen;
  w.bump();
  expect(w.seen("r2", B)).toBeGreaterThan(g);
});

test("the herdr runner's channel is apart", () => {
  const w = hubWake();
  const runner = waiting(w, "agents"),
    l = waiting(w, "r1", A);
  w.bump("r1", [A]);
  expect(runner.woke).toBe(false);
  w.bumpAgents();
  expect([runner.woke, l.woke]).toEqual([true, true]);
  expect(w.seen("agents")).toBe(w.agentsGen);
});

test("wakeSet: router ∪ mentions; the router never drops a mentioned agent; null router = all", async () => {
  const { wakeSet } = await import("../src/router-rule");
  expect(wakeSet([], [A])).toEqual([A]);
  expect(wakeSet([B], [A])).toEqual([A, B]);
  expect(wakeSet([A, B], [A])).toEqual([A, B]);
  expect(wakeSet([], [])).toEqual([]);
  expect(wakeSet(null, [A])).toBe(null);
});

function manual() {
  const timers: (() => void)[] = [];
  return {
    timers,
    schedule: (fn: () => void) => {
      timers.push(fn);
      return { cancel: () => timers.splice(timers.indexOf(fn), 1) };
    },
  };
}

test("hold: the mentioned agents and anonymous listeners wake now; the rest wait for the router's set", () => {
  const t = manual();
  const w = hubWake(t.schedule);
  const a = waiting(w, "r1", A),
    b = waiting(w, "r1", B),
    anon = waiting(w, "r1");
  w.hold("r1", 9, [A]);
  expect([a.woke, b.woke, anon.woke]).toEqual([true, false, true]);
  w.release("r1", 9, [A, B]);
  expect(b.woke).toBe(true);
  expect(t.timers).toHaveLength(0);
});

test("hold: the router said nobody else; no set before the deadline wakes all; a late set is dropped", () => {
  const t = manual();
  const w = hubWake(t.schedule);
  const b = waiting(w, "r1", B);
  w.hold("r1", 1, []);
  w.release("r1", 1, []);
  expect(b.woke).toBe(false);
  w.hold("r1", 2, []);
  t.timers[0]();
  expect(b.woke).toBe(true);
  const b2 = waiting(w, "r1", B);
  w.release("r1", 2, [B]);
  expect(b2.woke).toBe(false);
});
