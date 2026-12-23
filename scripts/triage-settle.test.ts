// The triage's focus mode (web/features/smart-inbox/TriageFocus.svelte) sends each action at once (Pamela, deco.chat
// thread 2ab5c1c0, m7349): no undo on exit. To change an item you go back to it and pick another action (canSettle):
// first what the routes let you take back, a concluded thread opens again and a snooze ends (settleSteps, sendSettle;
// chat-desktop#482). The stamp comes only once the server took it.
//   bun test scripts/triage-settle.test.ts
import { describe, expect, test } from "bun:test";
import {
  canSettle,
  focusHere,
  sendSettle,
  settleLocal,
  settleSteps,
  unsettleLocal,
  type BriefRow,
  type Receipt,
} from "../web/features/smart-inbox/brief";

const r = (key: string, did: Receipt["did"], until?: number): Receipt => ({
  key,
  title: key,
  did,
  ...(until ? { until } : {}),
});

describe("canSettle", () => {
  test("an open item takes every action", () => {
    for (const kind of ["done", "kept", "snoozed"] as const)
      expect(canSettle(null, kind)).toBe(true);
  });
  test("a snoozed item can be snoozed again, concluded or kept open", () => {
    expect(canSettle("snoozed", "snoozed")).toBe(true);
    expect(canSettle("snoozed", "done")).toBe(true);
    expect(canSettle("snoozed", "kept")).toBe(true);
  });
  test("a kept item can be concluded or snoozed, not kept again", () => {
    expect(canSettle("kept", "done")).toBe(true);
    expect(canSettle("kept", "snoozed")).toBe(true);
    expect(canSettle("kept", "kept")).toBe(false);
  });
  test("a concluded item takes another action, not E again", () => {
    expect(canSettle("done", "snoozed")).toBe(true);
    expect(canSettle("done", "kept")).toBe(true);
    expect(canSettle("done", "done")).toBe(false);
  });
  test("a replied item can still be concluded, snoozed or kept", () => {
    for (const kind of ["done", "kept", "snoozed"] as const)
      expect(canSettle("replied", kind)).toBe(true);
  });
});

describe("D: Dispensar", () => {
  test("an open item can be dismissed; a dismissed one can only still be concluded", () => {
    expect(canSettle(null, "dismissed")).toBe(true);
    expect(canSettle("dismissed", "done")).toBe(true);
    for (const kind of ["dismissed", "snoozed", "kept"] as const)
      expect(canSettle("dismissed", kind)).toBe(false);
  });
  test("a concluded thread opens again before D (a done thread cannot be dismissed)", () => {
    expect(settleSteps("done", "dismissed", "e1", 9)).toEqual([
      { t: "reopen" },
      { t: "dismissed" },
    ]);
    expect(settleSteps("snoozed", "dismissed", "e1", 9)).toEqual([
      { t: "unsnooze" },
      { t: "dismissed" },
    ]);
  });
});

describe("settleSteps", () => {
  test("an open item: only the action", () => {
    expect(settleSteps(null, "done", "e1", 9)).toEqual([{ t: "done" }]);
    expect(settleSteps(null, "snoozed", "e1", 9)).toEqual([
      { t: "snoozed", until: 9 },
    ]);
  });
  test("a concluded thread opens again before another action", () => {
    expect(settleSteps("done", "snoozed", "e1", 9)).toEqual([
      { t: "reopen" },
      { t: "snoozed", until: 9 },
    ]);
    expect(settleSteps("done", "kept", "e1", 9)).toEqual([
      { t: "reopen" },
      { t: "kept" },
    ]);
  });
  test("the room's main thread is never reopened", () => {
    expect(settleSteps("done", "snoozed", "main", 9)).toEqual([
      { t: "snoozed", until: 9 },
    ]);
  });
  test("a snooze ends before E or M; S again only sends the new time", () => {
    expect(settleSteps("snoozed", "done", "e1", 9)).toEqual([
      { t: "unsnooze" },
      { t: "done" },
    ]);
    expect(settleSteps("snoozed", "kept", "e1", 9)).toEqual([
      { t: "unsnooze" },
      { t: "kept" },
    ]);
    expect(settleSteps("snoozed", "snoozed", "e1", 9)).toEqual([
      { t: "snoozed", until: 9 },
    ]);
  });
  test("a kept item has nothing to take back", () => {
    expect(settleSteps("kept", "done", "e1", 9)).toEqual([{ t: "done" }]);
  });
});

describe("sendSettle", () => {
  const row = {
    group: "needs",
    key: "r/e1",
    book: "r",
    thread: "e1",
    refs: ["m1"],
  } as unknown as BriefRow;
  /** A port that records each request and answers `answers` in order (true when it runs out). */
  const fake = (answers: boolean[] = []) => {
    const calls: string[] = [];
    const next = (call: string) => {
      calls.push(call);
      return Promise.resolve(answers.shift() ?? true);
    };
    return {
      calls,
      port: {
        reopen: (r: { thread: string }) => next(`reopen ${r.thread}`),
        snooze: (r: { thread: string }, until: number) =>
          next(`snooze ${r.thread} ${until}`),
        done: (rows: readonly { thread: string; refs?: readonly string[] }[]) =>
          next(`done ${rows[0]!.thread} ${rows[0]!.refs?.join()}`),
        keep: (r: { thread: string }) => next(`keep ${r.thread}`),
        dismiss: (
          rows: readonly { thread: string; refs?: readonly string[] }[],
        ) => next(`dismiss ${rows[0]!.thread} ${rows[0]!.refs?.join()}`),
      },
    };
  };
  test("reopen, then the new action, in order", async () => {
    const f = fake();
    const out = await sendSettle(
      f.port,
      row,
      settleSteps("done", "snoozed", "e1", 9),
    );
    expect(out).toEqual({ ok: true, back: true });
    expect(f.calls).toEqual(["reopen e1", "snooze e1 9"]);
  });
  test("a refused reopen sends nothing else: the item stays concluded", async () => {
    const f = fake([false]);
    const out = await sendSettle(
      f.port,
      row,
      settleSteps("done", "kept", "e1", 9),
    );
    expect(out).toEqual({ ok: false, back: false });
    expect(f.calls).toEqual(["reopen e1"]);
  });
  test("reopened but the action refused: it is open on the server", async () => {
    const f = fake([true, false]);
    const out = await sendSettle(
      f.port,
      row,
      settleSteps("done", "snoozed", "e1", 9),
    );
    expect(out).toEqual({ ok: false, back: true });
  });
  test("D sends the row's waits too (a room's main clears them)", async () => {
    const f = fake();
    await sendSettle(f.port, row, settleSteps(null, "dismissed", "e1", 9));
    expect(f.calls).toEqual(["dismiss e1 m1"]);
  });
  test("a snooze ends at now before E, with the row's waits", async () => {
    const f = fake();
    await sendSettle(f.port, row, settleSteps("snoozed", "done", "e1", 9), 5);
    expect(f.calls).toEqual(["snooze e1 5", "done e1 m1"]);
  });
  test("a request that throws is a refusal", async () => {
    const out = await sendSettle(
      {
        ...fake().port,
        done: () => Promise.reject(new Error("offline")),
      },
      row,
      settleSteps(null, "done", "e1", 9),
    );
    expect(out).toEqual({ ok: false, back: false });
  });
});

describe("settleLocal", () => {
  test("a first action takes the item out and adds its receipt", () => {
    const next = settleLocal(
      { gone: ["a"], receipts: [r("a", "done")] },
      r("b", "snoozed", 9),
    );
    expect(next.gone).toEqual(["a", "b"]);
    expect(next.receipts).toEqual([r("a", "done"), r("b", "snoozed", 9)]);
  });
  test("a change keeps one receipt for the item: the new one", () => {
    const next = settleLocal(
      { gone: ["a", "b"], receipts: [r("b", "snoozed", 9), r("a", "done")] },
      r("b", "done"),
    );
    expect(next.gone).toEqual(["a", "b"]);
    expect(next.receipts).toEqual([r("a", "done"), r("b", "done")]);
  });
});

describe("unsettleLocal", () => {
  test("a refused first action: the item is open again, with no receipt", () => {
    const next = unsettleLocal(
      { gone: ["a", "b"], receipts: [r("a", "done"), r("b", "done")] },
      "b",
      null,
    );
    expect(next.gone).toEqual(["a"]);
    expect(next.receipts).toEqual([r("a", "done")]);
  });
  test("a refused change: the earlier receipt comes back", () => {
    const next = unsettleLocal(
      { gone: ["b"], receipts: [r("b", "done")] },
      "b",
      r("b", "snoozed", 9),
    );
    expect(next.gone).toEqual(["b"]);
    expect(next.receipts).toEqual([r("b", "snoozed", 9)]);
  });
});

describe("focusHere", () => {
  const tr = { keys: ["a", "b"] };
  test("the answer's item is on screen, same triage: move on", () => {
    expect(focusHere(tr, tr, "a", "a")).toBe(true);
  });
  test("you moved to another item while it was on its way: stay", () => {
    expect(focusHere(tr, tr, "b", "a")).toBe(false);
  });
  test("you left, or started another triage: stay", () => {
    expect(focusHere(null, tr, "a", "a")).toBe(false);
    expect(focusHere({ keys: ["a", "b"] }, tr, "a", "a")).toBe(false);
  });
});

describe("a reply and an action on the same item", () => {
  test("the item keeps one receipt: the last answer", () => {
    const after = settleLocal(
      settleLocal({ gone: [], receipts: [] }, r("a", "replied")),
      r("a", "done"),
    );
    expect(after.receipts).toEqual([r("a", "done")]);
    expect(after.gone).toEqual(["a"]);
  });
});
