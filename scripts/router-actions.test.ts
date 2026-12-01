// Router actions (src/routerActions.ts, Gimenes #4369, #4379): the server acts on a person's message by itself.
import { expect, test } from "bun:test";
import {
  ACTION_THRESHOLD_MIN,
  FEEDBACK_ACTIONS,
  FEEDBACK_READINGS,
  ROUTER_ACTIONS,
  ROUTER_READINGS,
  MARK_DONE_MAX,
  runRouterActions,
  type ActionMessage,
  type ActionRoom,
} from "../src/routerActions";
import type { Question } from "../src/jev";
import { compareBench } from "./router-bench-compare";

function room(over: Partial<ActionRoom> = {}) {
  const did: string[] = [];
  const r: ActionRoom = {
    isDm: false,
    openThread: (thread) => thread === "t1",
    listening: async () => true,
    hasThreadFrom: () => false,
    markDone: (thread, via) => void did.push(`done ${thread} ${via}`),
    makeAnswerThread: async (m) => void did.push(`answer ${m.id}`),
    ...over,
  };
  return { r, did };
}
const msg = (thread: string, text: string): ActionMessage => ({
  id: 7,
  thread,
  author: "a@x.test",
  text,
});
/** A fake Jev: records the questions it got and answers with fixed probabilities. */
function jev(p: Record<string, number> | null) {
  const calls: string[][] = [];
  const decide = async (
    _state: Record<string, string>,
    questions: Record<string, Question>,
  ) => {
    calls.push(Object.keys(questions));
    return p
      ? {
          answers: Object.fromEntries(
            Object.keys(questions).map((k) => [k, { noul: p[k] ?? 0 }]),
          ),
          cost: 0.00002,
        }
      : null;
  };
  return { decide, calls };
}

test("every action acts at 0.8 or more: the floor is never lowered (Gimenes #4435)", () => {
  expect(ACTION_THRESHOLD_MIN).toBe(0.8);
  for (const action of ROUTER_ACTIONS)
    expect(action.threshold).toBeGreaterThanOrEqual(ACTION_THRESHOLD_MIN);
});

test("every action and reading takes feedback, with no other change (Gimenes #4481)", () => {
  expect(FEEDBACK_ACTIONS).toEqual([
    "wake",
    ...ROUTER_ACTIONS.map((a) => a.name),
    ...ROUTER_READINGS.map((r) => r.name),
  ]);
  expect(FEEDBACK_ACTIONS).toContain("mark_done");
  expect(FEEDBACK_ACTIONS).toContain("answer_thread");
  expect(FEEDBACK_READINGS).toEqual(["waits"]);
});

test("a Jev close gives the room the message that closed it (opened again soon = a suggested case)", async () => {
  const seen: (ActionMessage | undefined)[] = [];
  const { r } = room({ markDone: (_t, _via, m) => void seen.push(m) });
  const m = msg("t1", "pode fechar");
  await runRouterActions(m, r, jev({ mark_done: 0.95 }).decide, { topic: "T" });
  expect(seen).toEqual([m]);
});

test("the exact phrase closes the thread with no model call, before any await", () => {
  const { r, did } = room();
  const j = jev({});
  void runRouterActions(msg("t1", "Mark as done."), r, j.decide, {
    topic: "T",
  });
  // Not awaited: the exact path already ran.
  expect(did).toEqual(["done t1 exact"]);
  expect(j.calls).toEqual([]);
});

test("free words in a thread: one Jev question; at 0.8 or more it closes the thread", async () => {
  const a = room(),
    yes = jev({ mark_done: 0.93 });
  expect(
    await runRouterActions(msg("t1", "pode fechar"), a.r, yes.decide, {
      topic: "T",
    }),
  ).toMatchObject({ action: "mark_done", via: "jev" });
  expect(yes.calls).toEqual([["mark_done"]]);
  expect(a.did).toEqual(["done t1 jev"]);
  const b = room(),
    no = jev({ mark_done: 0.6 });
  expect(
    (
      await runRouterActions(msg("t1", "está feito?"), b.r, no.decide, {
        topic: "T",
      })
    ).action,
  ).toBeNull();
  expect(b.did).toEqual([]);
});

test("mark_done asks only about short messages in an open thread", async () => {
  const { r } = room();
  const j = jev({ mark_done: 0.99 });
  await runRouterActions(
    msg("t1", "x".repeat(MARK_DONE_MAX + 1)),
    r,
    j.decide,
    { topic: "T" },
  );
  await runRouterActions(msg("closed", "pode fechar"), r, j.decide, {
    topic: "T",
  });
  await runRouterActions(msg("main", "pode fechar"), r, j.decide, {
    topic: "T",
  });
  expect(j.calls).toEqual([]);
});

test("answer_thread: a question in main, only when the author's Claude listens and no thread came from it", async () => {
  const q = msg("main", "quantas pessoas entraram essa semana?");
  const a = room(),
    j = jev({ answer_thread: 0.9 });
  expect(
    (await runRouterActions(q, a.r, j.decide, { topic: "main" })).action,
  ).toBe("answer_thread");
  expect(a.did).toEqual(["answer 7"]);
  const b = room({ listening: async () => false }),
    k = jev({ answer_thread: 0.9 });
  await runRouterActions(q, b.r, k.decide, { topic: "main" });
  expect(k.calls).toEqual([]);
  const c = room({ isDm: true }),
    l = jev({ answer_thread: 0.9 });
  await runRouterActions(q, c.r, l.decide, { topic: "main" });
  expect(l.calls).toEqual([]);
});

test("answer_thread: a veto at 0.5 or more stops it even when the question is sure", async () => {
  const q = msg(
    "main",
    "você pode adicionar um gráfico de vendas no dashboard?",
  );
  const a = room(),
    vetoed = jev({ answer_thread: 0.95, answer_thread_veto_do: 0.9 });
  expect(
    (await runRouterActions(q, a.r, vetoed.decide, { topic: "main" })).action,
  ).toBeNull();
  expect(vetoed.calls[0]).toEqual([
    "answer_thread",
    "answer_thread_veto_do",
    "answer_thread_veto_person",
  ]);
  const b = room(),
    clear = jev({ answer_thread: 0.95, answer_thread_veto_do: 0.1 });
  expect(
    (await runRouterActions(q, b.r, clear.decide, { topic: "main" })).action,
  ).toBe("answer_thread");
});

test("Jev down: no action", async () => {
  const { r, did } = room();
  expect(
    (
      await runRouterActions(msg("t1", "pode fechar"), r, jev(null).decide, {
        topic: "T",
      })
    ).action,
  ).toBeNull();
  expect(did).toEqual([]);
});

test("the bench check fails when a case misses, a score goes down or false yes goes up, and shows new parts", () => {
  const base = { wake: { right: 18, n: 20 } };
  const all = compareBench(base, {
    wake: { right: 20, n: 20 },
    wake_d1: { right: 4, n: 4 },
    actions: { mark_done: { right: 24, n: 24, falseYes: 0 } },
  });
  expect(all.worse).toBe(false);
  expect(all.markdown).toContain(
    "| mark_done | — | 24/24 (100%) · falso sim 0 | novo |",
  );
  expect(all.markdown).toContain("| acordar (D1) | — | 4/4 (100%) | novo |");
  // Every case must pass (Gimenes #4444): the same score as main is not enough, and a new part is held to it too.
  expect(compareBench(base, { wake: { right: 18, n: 20 } }).worse).toBe(true);
  expect(
    compareBench(base, {
      wake: { right: 20, n: 20 },
      wake_d1: { right: 3, n: 4 },
    }).worse,
  ).toBe(true);
  expect(compareBench(base, { wake: { right: 17, n: 20 } }).worse).toBe(true);
  const a = { actions: { mark_done: { right: 20, n: 24, falseYes: 0 } } };
  expect(
    compareBench(a, {
      actions: { mark_done: { right: 21, n: 24, falseYes: 1 } },
    }).worse,
  ).toBe(true);
  expect(compareBench(a, { actions: {} }).worse).toBe(true);
});

test("the bench shows the address part (msg 7268, PR 3): new on a base without it, and every case must pass", () => {
  const base = { wake: { right: 20, n: 20 } };
  const head = compareBench(base, { wake: { right: 20, n: 20 }, to: { right: 5, n: 5 } });
  expect(head.worse).toBe(false);
  expect(head.markdown).toContain("| endereço | — | 5/5 (100%) | novo |");
  expect(compareBench(base, { wake: { right: 20, n: 20 }, to: { right: 4, n: 5 } }).worse).toBe(true);
});

/** A room with people, for the waits reading. */
function peopleRoom(tagged: string[] = []) {
  const saved: string[][] = [];
  const { r, did } = room({
    people: async () => ({
      others: [
        { email: "ana@x.test", name: "Ana" },
        { email: "bruno@x.test", name: "Bruno" },
      ],
      roster: "Eu, Ana, Bruno",
      before: "",
      author: "Eu",
      tagged,
    }),
    saveWaits: async (_m, emails) => void saved.push(emails),
  });
  return { r, did, saved };
}

test("waits rides in the same Jev call as the actions, and stores who the message waits on", async () => {
  const a = peopleRoom();
  const j = jev({ mark_done: 0.1, waits_p0: 0.9, waits_p1: 0.2 });
  const r = await runRouterActions(msg("t1", "Ana, revisa?"), a.r, j.decide, {
    topic: "T",
  });
  expect(j.calls).toEqual([["mark_done", "waits_p0", "waits_p1"]]);
  expect(r.read.waits).toEqual(["ana@x.test"]);
  expect(a.saved).toEqual([["ana@x.test"]]);
  expect(r.action).toBeNull();
});

test("waits alone still makes the call (a long message in a thread), and @mentions decide over Jev", async () => {
  const a = peopleRoom(["bruno@x.test"]);
  const j = jev({ waits_p0: 0.95, waits_p1: 0.1 });
  const r = await runRouterActions(
    msg("t1", "x".repeat(MARK_DONE_MAX + 1)),
    a.r,
    j.decide,
    { topic: "T" },
  );
  expect(j.calls).toEqual([["waits_p0", "waits_p1"]]);
  expect(r.read.waits).toEqual(["bruno@x.test"]);
});

test("waits: Jev down or the exact phrase saves nothing (findWaits reads it later)", async () => {
  const a = peopleRoom();
  await runRouterActions(msg("t1", "pode fechar"), a.r, jev(null).decide, {
    topic: "T",
  });
  const b = peopleRoom();
  await runRouterActions(msg("t1", "Mark as done"), b.r, jev({}).decide, {
    topic: "T",
  });
  expect(a.saved).toEqual([]);
  expect(b.saved).toEqual([]);
});
