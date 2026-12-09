// The optimistic primitive (web/features/optimistic) and the waits overlay on it: one classification, one confirm
// rule (the server's copy or a read that began after the answer; CONFIRM_MS a backstop), transactions that settle
// their children together.
import { expect, test } from "bun:test";
import { get } from "svelte/store";
import {
  attempt,
  classify,
  CONFIRM_MS,
  createOverlay,
  transaction,
  createAction,
} from "../web/features/optimistic";
import type { ClientClock as Clock } from "../web/lib/client/clock";
import {
  answers,
  answeredBy,
  createOptimisticWaits,
} from "../web/features/waits/optimistic";
import type { MeResult } from "../shared/schemas";

type Wait = MeResult["waits"][number];
const wait = (book_id: string, ref: string, thread = "main") =>
  ({ book_id, ref, thread }) as unknown as Wait;
function manual() {
  const jobs = new Map<number, { fn: () => void; ms: number }>();
  let next = 0;
  const clock: Clock = {
    schedule: (fn, ms) => {
      jobs.set(++next, { fn, ms });
      return next;
    },
    cancel: (handle) => void jobs.delete(handle as number),
  };
  const run = () => {
    for (const [id, job] of [...jobs]) {
      jobs.delete(id);
      job.fn();
    }
  };
  return { clock, jobs, run };
}
function harness(initial: Wait[]) {
  const time = manual();
  const overlay = createOptimisticWaits(time.clock);
  let server = initial;
  overlay.source(() => server);
  return {
    ...time,
    overlay,
    shown: () => overlay.apply(server).map((one) => one.ref),
    setServer: (waits: Wait[]) => (server = waits),
  };
}

test("classify: ok, refused, lost", () => {
  expect(classify({ ok: true })).toBe("ok");
  expect(classify({ ok: false, error: "blocked" })).toBe("refused");
  for (const error of ["timeout", "disconnected", "server error"])
    expect(classify({ ok: false, error })).toBe("lost");
  expect(classify(new Error("network"))).toBe("lost");
  expect(classify(new Error("offline"))).toBe("refused");
  expect(classify(Object.assign(new Error("x"), { status: 403 }))).toBe(
    "refused",
  );
  expect(classify(Object.assign(new Error("x"), { status: 502 }))).toBe("lost");
});

test("attempt: a send that throws before it starts is refused; one that rejects is lost", async () => {
  expect(
    (
      await attempt(() => {
        throw new Error("boom");
      })
    ).outcome,
  ).toBe("refused");
  expect((await attempt(() => Promise.reject(new Error("x")))).outcome).toBe(
    "lost",
  );
  expect((await attempt(async () => ({ ok: true }))).outcome).toBe("ok");
});

test("a transaction settles its children together, once", () => {
  const time = manual();
  const a = createOverlay<string>({ clock: time.clock }),
    b = createOverlay<string>({ clock: time.clock });
  let settled = 0;
  const tx = transaction(a.add("x"), b.add("y"), {
    settle: () => void settled++,
  });
  tx.settle("refused");
  tx.settle("ok");
  expect(a.values()).toEqual([]);
  expect(b.values()).toEqual([]);
  expect(settled).toBe(1);
});

test("an action: refused is an error, lost stays busy and unconfirmed, ok waits for confirm or the backstop", async () => {
  const time = manual();
  const phases: string[] = [];
  const action = createAction((phase) => phases.push(phase), time.clock);
  await action.run(() => ({ ok: false, error: "blocked" }));
  expect(action.busy()).toBe(false);
  await action.run(() => ({ ok: false, error: "timeout" }));
  expect(action.busy()).toBe(true);
  action.reset();
  await action.run(() => ({ ok: true }));
  expect(action.busy()).toBe(true);
  action.confirm();
  await action.run(() => ({ ok: true }));
  time.run();
  expect(phases).toEqual([
    "pending",
    "error",
    "pending",
    "unconfirmed",
    "idle",
    "pending",
    "idle",
    "pending",
    "unconfirmed",
  ]);
  await action.run(
    () => ({ ok: true }),
    () => true,
  );
  expect(action.busy()).toBe(false);
});

test("ok and lost keep until confirmed by the server's copy, with CONFIRM_MS as the backstop", () => {
  const time = manual();
  let server = "";
  const o = createOverlay<string>({
    clock: time.clock,
    confirmed: (v) => v === server,
  });
  o.add("a").settle("ok");
  o.add("b").settle("lost");
  const pending = o.add("c");
  expect(o.values()).toEqual(["a", "b", "c"]);
  server = "a";
  o.sync();
  expect(o.values()).toEqual(["b", "c"]);
  // An unanswered one is never confirmed by the server's copy.
  server = "c";
  o.sync();
  expect(o.values()).toEqual(["b", "c"]);
  expect([...time.jobs.values()].every((job) => job.ms === CONFIRM_MS)).toBe(
    true,
  );
  time.run();
  expect(o.values()).toEqual(["c"]);
  pending.settle("ok");
  expect(o.values()).toEqual([]);
  expect(time.jobs.size).toBe(0);
});

test("a hide takes the matching waits out at once and a refusal brings them back", () => {
  const h = harness([wait("r1", "m5"), wait("r1", "m6"), wait("r2", "m7")]);
  const before = get(h.overlay);
  const hidden = h.overlay.hide((one) => one.book_id === "r1");
  expect(get(h.overlay)).toBeGreaterThan(before);
  expect(h.shown()).toEqual(["m7"]);
  hidden.settle("refused");
  expect(h.shown()).toEqual(["m5", "m6", "m7"]);
});

test("an answered hide stays over a stale read and ends with a read that began after the answer", () => {
  const h = harness([wait("r1", "m5")]);
  const stale = h.overlay.mark();
  h.overlay.hide((one) => one.ref === "m5").settle("ok");
  h.overlay.sync(stale);
  expect(h.shown()).toEqual([]);
  h.overlay.sync(h.overlay.mark());
  expect(h.shown()).toEqual(["m5"]);
});

test("a lost hide stays like an answered one; the backstop ends it", () => {
  const h = harness([wait("r1", "m5")]);
  h.overlay.hide(() => true).settle("lost");
  expect(h.shown()).toEqual([]);
  h.run();
  expect(h.shown()).toEqual(["m5"]);
});

test("a wait that comes after the hide is not hidden; nothing matching is a no-op", () => {
  const h = harness([wait("r1", "m5")]);
  h.overlay.hide((one) => one.book_id === "r1");
  h.setServer([wait("r1", "m5"), wait("r1", "m9")]);
  expect(h.shown()).toEqual(["m9"]);
  h.overlay.hide(() => false).settle("refused");
  expect(h.shown()).toEqual(["m9"]);
});

test("answers mirrors the server: the message's ask (r, the answer to a Home request, is gone)", () => {
  const match = answers("r1", 5, "t1");
  expect(match(wait("r1", "m5", "x"))).toBe(true);
  expect(match(wait("r1", "r3", "t1"))).toBe(false);
  expect(match(wait("r1", "m6", "t1"))).toBe(false);
  expect(match(wait("r2", "m5", "t1"))).toBe(false);
});

test("answeredBy mirrors answeredHere: a reply clears the thread's ready-to-close, not a quiet thread wait", () => {
  const w = (ref: string, thread: string, text = "") =>
    ({ book_id: "r1", ref, thread, text }) as unknown as Wait;
  const match = answeredBy("r1", "t1", undefined);
  expect(match(w("et1", "t1", "review|3/3"))).toBe(true);
  expect(match(w("et1", "t1", "doing|1/3"))).toBe(false);
  expect(match(w("et2", "t2", "review|3/3"))).toBe(false);
  expect(match(w("m4", "t1"))).toBe(true);
  expect(match(w("t9", "t1"))).toBe(false);
  expect(answeredBy("r1", "main", 7)(w("a7", "x"))).toBe(true);
  expect(answeredBy("r2", "t1", undefined)(w("et1", "t1", "review|3/3"))).toBe(
    false,
  );
});

test("answers (a reaction) clears the thread's ready-to-close, like a reply", () => {
  const w = (ref: string, thread: string, text = "") =>
    ({ book_id: "r1", ref, thread, text }) as unknown as Wait;
  expect(answers("r1", 5, "t1")(w("et1", "t1", "review|3/3"))).toBe(true);
  expect(answers("r1", 5, "t1")(w("et1", "t1", "doing|1/3"))).toBe(false);
  expect(answers("r1", 5, "t1")(w("et2", "t2", "review|3/3"))).toBe(false);
  expect(answers("r2", 5, "t1")(w("et1", "t1", "review|3/3"))).toBe(false);
});

test("opening a conversation hides its number at once, listed or not, until /api/me comes back without it", () => {
  // The list is capped (60 rows, u last): the room's u for e9 is not in it, but its count is.
  const h = harness([wait("r1", "ue1", "e1")]);
  const counts = { r1: { e1: 1, e9: 1, main: 1 } };
  const opened = h.overlay.hideUnread("r1", "e9");
  expect(h.overlay.applyCounts(counts)).toEqual({ r1: { e1: 1, main: 1 } });
  const listed = h.overlay.hideUnread("r1", "e1");
  expect(h.shown()).toEqual([]); // its listed u goes too
  expect(h.overlay.applyCounts(counts)).toEqual({ r1: { main: 1 } });
  opened.settle("ok");
  listed.settle("ok");
  // The read that began after both answers confirms them: the server's own copy is drawn again.
  h.overlay.sync(h.overlay.mark());
  expect(h.overlay.applyCounts(counts)).toBe(counts);
});

test("an unread alert draws its number at once; /api/me replaces it once a poke came, and a read hides it", () => {
  const h = harness([]);
  const counts = { r1: { main: 1 } };
  h.overlay.arrive("r2", "e1");
  h.overlay.arrive("r1", "main"); // already counted: still 1
  expect(h.overlay.applyCounts(counts)).toEqual({
    r1: { main: 1 },
    r2: { e1: 1 },
  });
  // A read of /api/me with no poke since the alert may predate the u row: the guess stays.
  h.overlay.settleArrived(counts);
  expect(h.overlay.applyCounts(counts)).toEqual({
    r1: { main: 1 },
    r2: { e1: 1 },
  });
  // After a "me" poke, /api/me is the truth: here it does not count r2 (the person read it elsewhere).
  h.overlay.armArrived();
  h.overlay.settleArrived(counts);
  expect(h.overlay.applyCounts(counts)).toBe(counts);
  // Opening the conversation takes the guess out at once, like the server's number.
  h.overlay.arrive("r3", "main");
  h.overlay.hideUnread("r3", "main").settle("ok");
  expect(h.overlay.applyCounts(counts)).toEqual(counts);
  h.overlay.sync(h.overlay.mark());
  expect(h.overlay.applyCounts(counts)).toBe(counts);
});
