// The triage's focus mode (web/features/smart-inbox/TriageFocus.svelte) sends each action at once (Pamela, deco.chat
// thread 2ab5c1c0, m7349): no undo on exit. To change an item you go back to it and pick another action, as far as the
// server lets you (canSettle). A refused request puts the item back as it was (unsettleLocal).
//   bun test scripts/triage-settle.test.ts
import { describe, expect, test } from "bun:test";
import {
  canSettle,
  settleLocal,
  unsettleLocal,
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
  test("a concluded or replied item stays: no route opens it again", () => {
    for (const kind of ["done", "kept", "snoozed"] as const) {
      expect(canSettle("done", kind)).toBe(false);
      expect(canSettle("replied", kind)).toBe(false);
    }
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
