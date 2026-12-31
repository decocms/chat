// The continuous triage, its 5 s "Desfazer" and "N dispensadas · ver" (deco.chat room b1e9be13fb69, thread 1bc9d93e;
// Pamela: "fila contínua mesmo", no stop every 10). What gets a new answer while you triage joins the queue next, with
// "voltou"; each action of one row can be taken back for 5 s (Z or ⌘Z); what you dismissed today has "Trazer de volta".
// The rules are pure (web/features/smart-inbox/brief.ts), so SmartBrief and this test read the same ones.
//   bun test scripts/triage-continuous.test.ts
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type {
  BriefDone,
  BriefNeed,
  BriefSweep,
  InboxBrief,
} from "../shared/inboxBrief";
import {
  batchReceipt,
  briefLocal,
  cameBack,
  dismissedList,
  doneToday,
  emptyLocal,
  growQueue,
  leaveLocal,
  putBackLocal,
  receiptsOf,
  returnedKeys,
  saveBriefLocal,
  sendUndo,
  undoKey,
  undoStep,
  unsettleLocal,
  type BriefRow,
  type Receipt,
} from "../web/features/smart-inbox/brief";

const NOW = Date.parse("2026-12-29T10:00:00-03:00");
const need = (key: string, refs: string[], more: Partial<BriefNeed> = {}) =>
  ({
    key,
    book: key.split("/")[0]!,
    room: "Sala de teste",
    thread: key.split("/")[1]!,
    title: `Thread ${key}`,
    since: NOW - 3600e3,
    verb: "reply",
    refs,
    ...more,
  }) satisfies BriefNeed;
const brief = (needs: BriefNeed[], more: Partial<InboxBrief> = {}) =>
  ({
    v: 1,
    day: "2026-12-29",
    at: NOW,
    name: null,
    needs,
    done: [],
    stuck: [],
    total: { needs: needs.length, done: 0, stuck: 0 },
    ...more,
  }) satisfies InboxBrief;
const receipt = (key: string, more: Partial<Receipt> = {}): Receipt => ({
  key,
  title: key,
  did: "done",
  at: NOW - 60e3,
  ...more,
});

describe("cameBack", () => {
  const row = (refs: string[], more: Partial<BriefNeed> = {}): BriefRow => ({
    group: "needs",
    ...need("r1/t1", refs, more),
  });
  test("what needs you comes back with an ask you did not have", () => {
    const r = receipt("r1/t1", { refs: ["m1"] });
    expect(cameBack(row(["m1"]), r)).toBe(false);
    expect(cameBack(row(["m1", "m7"]), r)).toBe(true);
  });
  test("or with a new reason to come back", () => {
    const r = receipt("r1/t1", { refs: ["m1"], did: "dismissed" });
    expect(cameBack(row(["m1"], { back: "mention" }), r)).toBe(true);
    expect(
      cameBack(
        row(["m1"], { back: "mention" }),
        receipt("r1/t1", { refs: ["m1"], back: "mention" }),
      ),
    ).toBe(false);
  });
  test("what looks done comes back with a newer line", () => {
    const done = (since: number): BriefRow => ({
      group: "done",
      key: "r1/t2",
      book: "r1",
      room: "Sala de teste",
      thread: "t2",
      title: "Pronto",
      since,
      proof: "said",
    });
    const r = receipt("r1/t2", { did: "kept" });
    expect(cameBack(done(NOW - 120e3), r)).toBe(false);
    expect(cameBack(done(NOW), r)).toBe(true);
  });
  test("a receipt with no time never brings one back", () => {
    expect(
      cameBack(row(["m1", "m9"]), { key: "r1/t1", title: "", did: "done" }),
    ).toBe(false);
  });
});

describe("returnedKeys", () => {
  test("only what you acted on here, and only what came back", () => {
    const b = brief([
      need("r1/t1", ["m1", "m8"]),
      need("r1/t2", ["m2"]),
      need("r1/t3", ["m3"]),
    ]);
    const local = {
      gone: ["r1/t1", "r1/t2"],
      receipts: [
        receipt("r1/t1", { refs: ["m1"] }),
        receipt("r1/t2", { refs: ["m2"], did: "replied" }),
      ],
    };
    expect(returnedKeys(b, local)).toEqual(["r1/t1"]);
  });
});

// "Concluir todas" and "Dispensar N paradas": one receipt, and each of its rows comes back on its own.
describe("a batch's rows come back one by one", () => {
  const sweep = (key: string, refs: string[]): BriefSweep => ({
    ...need(key, refs),
    why: "read",
  });
  const done = (key: string, since = NOW - 3600e3): BriefDone => ({
    key,
    book: key.split("/")[0]!,
    room: "Sala de teste",
    thread: key.split("/")[1]!,
    title: key,
    since,
    proof: "said",
  });
  const swept = () => {
    const rows = [sweep("r1/t1", ["m1"]), sweep("r1/t2", ["m2"])];
    return leaveLocal(
      emptyLocal(),
      rows.map((r) => r.key),
      [batchReceipt("sweep", "2 dispensadas", rows, "dismissed", NOW)],
    );
  };
  const concluded = () => {
    const rows = [done("r1/t1"), done("r1/t2")];
    return leaveLocal(
      emptyLocal(),
      rows.map((r) => r.key),
      [batchReceipt("batch", "2 concluídas", rows, "done", NOW)],
    );
  };
  /** SmartBrief mergeBrief: what came back is open again; its receipt still counts. */
  const back = (local: ReturnType<typeof swept>, keys: string[]) => ({
    ...local,
    gone: local.gone.filter((k) => !keys.includes(k)),
  });

  test("Dispensar N: a new ask, or a new voltou, brings back that row only", () => {
    const same = [need("r1/t1", ["m1"]), need("r1/t2", ["m2"])];
    expect(returnedKeys(brief(same), swept())).toEqual([]);
    for (const again of [
      need("r1/t1", ["m1", "m9"]),
      need("r1/t1", ["m1"], { back: "mention" }),
    ])
      expect(returnedKeys(brief([again, same[1]!]), swept())).toEqual([
        "r1/t1",
      ]);
  });
  test("Concluir todas: a newer line, or an ask, brings back that row only", () => {
    const still = done("r1/t2");
    expect(
      returnedKeys(brief([], { done: [done("r1/t1"), still] }), concluded()),
    ).toEqual([]);
    expect(
      returnedKeys(
        brief([], { done: [done("r1/t1", NOW + 1), still] }),
        concluded(),
      ),
    ).toEqual(["r1/t1"]);
    expect(
      returnedKeys(
        brief([need("r1/t1", ["m4"])], { done: [still] }),
        concluded(),
      ),
    ).toEqual(["r1/t1"]);
  });
  test("Feito hoje counts each thread once, also when it is settled again", () => {
    const open = back(swept(), ["r1/t1"]);
    expect(doneToday(open.receipts)).toBe(2);
    const again = leaveLocal(
      open,
      ["r1/t1"],
      [receipt("r1/t1", { refs: ["m1", "m9"], at: NOW + 5 })],
    );
    expect(doneToday(again.receipts)).toBe(2);
    // The other row of the batch still comes back by itself.
    expect(
      returnedKeys(
        brief([need("r1/t1", ["m1", "m9"]), need("r1/t2", ["m2", "m8"])]),
        again,
      ),
    ).toEqual(["r1/t2"]);
  });
  test("one settled alone that came back, settled again, counts once too", () => {
    const first = leaveLocal(emptyLocal(), ["r1/t1"], [receipt("r1/t1")]);
    const again = leaveLocal(
      back(first, ["r1/t1"]),
      ["r1/t1"],
      [receipt("r1/t1", { did: "snoozed" })],
    );
    expect(again.receipts.map((r) => r.did)).toEqual(["snoozed"]);
  });
  test("a refused action on a row that came back keeps the count", () => {
    const open = back(swept(), ["r1/t1"]);
    const did = [receipt("r1/t1", { did: "snoozed" })];
    const refused = putBackLocal(
      leaveLocal(open, ["r1/t1"], did),
      ["r1/t1"],
      did,
      receiptsOf(open.receipts, ["r1/t1"]),
    );
    expect(refused.gone).toEqual(["r1/t2"]);
    expect(doneToday(refused.receipts)).toBe(2);
    expect(refused.receipts.map((r) => r.did)).toEqual([
      "dismissed",
      "dismissed",
    ]);
  });
  test("a refused batch opens all its rows, with nothing counted", () => {
    const local = swept();
    expect(putBackLocal(local, local.gone, local.receipts, [])).toEqual({
      gone: [],
      receipts: [],
    });
  });
  test("one row brought back by hand leaves the batch; the last one takes it", () => {
    const one = unsettleLocal(swept(), "r1/t1", null);
    expect(one.gone).toEqual(["r1/t2"]);
    expect(doneToday(one.receipts)).toBe(1);
    expect(unsettleLocal(one, "r1/t2", null).receipts).toEqual([]);
  });

  describe("kept on this device (localStorage)", () => {
    const KEY = "vb.smartBrief";
    const had = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    let saved: Map<string, string>;
    beforeEach(() => {
      saved = new Map();
      Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: {
          getItem: (k: string) => saved.get(k) ?? null,
          setItem: (k: string, v: string) => void saved.set(k, v),
        },
      });
    });
    afterEach(() => {
      if (had) Object.defineProperty(globalThis, "localStorage", had);
      else Reflect.deleteProperty(globalThis, "localStorage");
    });
    test("a batch's row comes back after a reload too", () => {
      saveBriefLocal("batch-new:20", { ...emptyLocal(), ...swept() });
      // Another id reads the storage, not this tab's copy, as a reload does.
      saved.set(
        KEY,
        saved.get(KEY)!.replace("batch-new:20", "batch-reload:20"),
      );
      const local = briefLocal("batch-reload:20");
      expect(doneToday(local.receipts)).toBe(2);
      expect(returnedKeys(brief([need("r1/t1", ["m1", "m9"])]), local)).toEqual(
        ["r1/t1"],
      );
    });
    test("a batch saved before this still loads and counts; its rows stay out", () => {
      saved.set(
        KEY,
        JSON.stringify({
          id: "batch-old:20",
          gone: ["r1/t1", "r1/t2", "r1/t3"],
          receipts: [
            {
              key: "sweep:2:1",
              title: "2 dispensadas",
              did: "dismissed",
              n: 2,
            },
            receipt("r1/t3", { refs: ["m3"] }),
          ],
        }),
      );
      const local = briefLocal("batch-old:20");
      expect(doneToday(local.receipts)).toBe(3);
      const b = brief([need("r1/t1", ["m9"]), need("r1/t3", ["m3", "m8"])]);
      expect(returnedKeys(b, local)).toEqual(["r1/t3"]);
      const next = leaveLocal(local, ["r1/t3"], [receipt("r1/t3")]);
      expect(doneToday(next.receipts)).toBe(3);
    });
  });
});

describe("growQueue", () => {
  test("new rows go right after the item on screen", () => {
    expect(growQueue({ keys: ["a", "b", "c"], at: 1 }, ["x", "y"])).toEqual({
      keys: ["a", "b", "x", "y", "c"],
      at: 1,
    });
  });
  test("one that came back moves there; the item on screen stays", () => {
    expect(growQueue({ keys: ["a", "b", "c", "d"], at: 2 }, ["a"])).toEqual({
      keys: ["b", "c", "a", "d"],
      at: 1,
    });
    expect(growQueue({ keys: ["a", "b"], at: 1 }, ["b"])).toEqual({
      keys: ["a", "b"],
      at: 1,
    });
  });
  test("an empty queue takes them all", () => {
    expect(growQueue({ keys: [], at: 0 }, ["x"])).toEqual({
      keys: ["x"],
      at: 0,
    });
  });
});

describe("Desfazer", () => {
  test("Concluir opens again, Dispensar ends, Adiar ends now, Manter aberta is forgotten", () => {
    expect(undoStep("done", "t1")).toEqual({ t: "reopen" });
    expect(undoStep("dismissed", "t1")).toEqual({ t: "undismiss" });
    expect(undoStep("snoozed", "t1")).toEqual({ t: "unsnooze" });
    expect(undoStep("kept", "t1")).toEqual({ t: "unkeep" });
  });
  test("a reply, and a room's main concluded or dismissed, have nothing to take back", () => {
    expect(undoStep("replied", "t1")).toBeNull();
    expect(undoStep("reminded", "t1")).toBeNull();
    expect(undoStep("done", "main")).toBeNull();
    expect(undoStep("dismissed", "main")).toBeNull();
    expect(undoStep("snoozed", "main")).toEqual({ t: "unsnooze" });
  });
  test("each way back is one request, and says it is an undo", async () => {
    const calls: string[] = [];
    const port = {
      reopen: async () => (calls.push("reopen"), true),
      snooze: async (_: unknown, until: number, undo?: boolean) => (
        calls.push(`snooze:${until}:${undo}`),
        true
      ),
      keep: async (_: unknown, undo?: boolean) => (
        calls.push(`keep:${undo}`),
        true
      ),
      undismiss: async (_: unknown, via: string) => (
        calls.push(`undismiss:${via}`),
        true
      ),
    };
    const row = { book: "r1", thread: "t1" };
    for (const t of ["reopen", "unsnooze", "unkeep", "undismiss"] as const)
      expect(await sendUndo(port, row, { t }, NOW)).toBe(true);
    expect(calls).toEqual([
      "reopen",
      `snooze:${NOW}:true`,
      "keep:true",
      "undismiss:undo",
    ]);
  });
  test("a failure, or no way back here, is false", async () => {
    const port = {
      reopen: async () => {
        throw new Error("offline");
      },
      snooze: async () => false,
      keep: async () => true,
    };
    const row = { book: "r1", thread: "t1" };
    expect(await sendUndo(port, row, { t: "reopen" })).toBe(false);
    expect(await sendUndo(port, row, { t: "unsnooze" })).toBe(false);
    expect(await sendUndo(port, row, { t: "undismiss" })).toBe(false);
  });
  test("Z and ⌘Z, never while typing nor with Shift", () => {
    expect(undoKey({ key: "z" })).toBe(true);
    expect(undoKey({ key: "Z" })).toBe(true);
    expect(undoKey({ key: "z", shiftKey: true })).toBe(false);
    expect(undoKey({ key: "z", altKey: true })).toBe(false);
    expect(undoKey({ key: "x" })).toBe(false);
    expect(
      undoKey({ key: "z", target: { tagName: "TEXTAREA" } as EventTarget }),
    ).toBe(false);
    expect(
      undoKey({
        key: "z",
        target: { isContentEditable: true } as unknown as EventTarget,
      }),
    ).toBe(false);
  });
});

describe("N dispensadas", () => {
  const d = (key: string, since: number) => ({
    key,
    book: key.split("/")[0]!,
    room: "Sala de teste",
    thread: key.split("/")[1]!,
    title: key,
    since,
  });
  test("what you dismissed here first, then the summary's, once each", () => {
    const row: BriefRow = { group: "needs", ...need("r1/t1", ["m1"]) };
    const list = dismissedList(
      brief([], { dismissed: [d("r1/t1", NOW - 9e5), d("r2/t5", NOW - 8e5)] }),
      {
        gone: ["r1/t1"],
        receipts: [receipt("r1/t1", { did: "dismissed", at: NOW })],
        rows: { "r1/t1": row },
      },
    );
    expect(list.map((x) => [x.key, x.since])).toEqual([
      ["r1/t1", NOW],
      ["r2/t5", NOW - 8e5],
    ]);
  });
  test("not what you brought back, a batch, a room's main or what is in the summary again", () => {
    const main: BriefRow = { group: "needs", ...need("r3/main", ["m1"]) };
    const list = dismissedList(
      brief([need("r2/t5", ["m4"])], {
        dismissed: [d("r2/t5", NOW), d("r2/t6", NOW)],
      }),
      {
        gone: ["r3/main"],
        receipts: [
          receipt("sweep:2:1", { did: "dismissed", n: 2 }),
          receipt("r3/main", { did: "dismissed" }),
        ],
        rows: { "r3/main": main },
        restored: ["r2/t6"],
      },
    );
    expect(list).toEqual([]);
  });
  test("Feito hoje counts each row of a batch", () => {
    expect(
      doneToday([receipt("a"), receipt("batch:3:1", { n: 3 }), receipt("b")]),
    ).toBe(5);
  });
});
