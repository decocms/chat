// "Feito" for each kind of wait (web/features/waits/doneAction.ts): one rule per kind, the same in a room, the Inbox
// and the Home's workspace.
import { expect, test } from "bun:test";
import {
  doneActions,
  doneTitle,
  firstDone,
  type DoneWait,
} from "../web/features/waits/doneAction";

const w = (ref: string, extra: Partial<DoneWait> & { ts?: number } = {}) => ({
  ref,
  thread: "e1",
  text: "",
  author: "",
  ...extra,
});
const labels = (wait: DoneWait) => doneActions(wait).map((a) => a.label);

test("m and b: Responder, or ✓ Feito with Desfazer", () => {
  for (const ref of ["m5", "b6"]) {
    expect(labels(w(ref))).toEqual(["Responder", "Feito"]);
    expect(doneActions(w(ref))[0]!.effect).toEqual({ kind: "compose" });
    expect(doneActions(w(ref))[1]!.effect).toEqual({
      kind: "resolve",
      undo: true,
    });
  }
});

test("r: ✓ Ciente resolves it at once; a reply does too", () => {
  expect(labels(w("r9"))).toEqual(["Ciente", "Responder"]);
  expect(doneActions(w("r9"))[0]!.effect).toEqual({
    kind: "resolve",
    undo: false,
  });
});

test("t: Aprovar sets the task done, Devolver back to doing", () => {
  const [approve, back] = doneActions(w("tk1"));
  expect(approve!.effect).toEqual({
    kind: "command",
    command: { t: "task.status", id: "k1", status: "done" },
  });
  expect(back!.effect).toEqual({
    kind: "command",
    command: { t: "task.status", id: "k1", status: "doing" },
  });
});

test("a: its choices answer it, Outra coisa… opens the composer", () => {
  const about = JSON.stringify({ options: ["Sim", "Não"], multi: false });
  expect(labels(w("a3", { about }))).toEqual(["Sim", "Não", "Outra coisa…"]);
  expect(doneActions(w("a3", { about }))[1]!.effect).toEqual({
    kind: "answer",
    text: "Não",
  });
  expect(labels(w("a3"))).toEqual(["Outra coisa…"]);
});

test("e: Marcar feito closes the thread, Ainda não stops asking here", () => {
  expect(doneActions(w("e1"))[0]!.effect).toEqual({
    kind: "command",
    command: { t: "epic.status", id: "1", status: "done" },
  });
  expect(doneActions(w("e1"))[1]!.effect).toEqual({ kind: "dismiss" });
  expect(doneActions(w("x1"))).toEqual([]);
  expect(doneTitle(w("x1"))).toBe("");
});

test("the bar shows the highest kind first (b › a › m › t › r › e), then the oldest", () => {
  const list = [
    w("r1", { ts: 1 }),
    w("m2", { ts: 5 }),
    w("t3", { ts: 2 }),
    w("m4", { ts: 3 }),
  ];
  expect(firstDone(list)?.ref).toBe("m4");
  expect(firstDone(list, ["t", "r"])?.ref).toBe("t3");
  expect(firstDone([...list, w("b9", { ts: 9 })])?.ref).toBe("b9");
  expect(firstDone([])).toBeUndefined();
});
