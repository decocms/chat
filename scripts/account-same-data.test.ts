// The same /api/me again is no change: what did not change keeps its object (web/lib/keep.ts), so no reader runs.
import { expect, test } from "bun:test";
import type { MeResult } from "../shared/schemas";
import type { HomeApi } from "../web/features/home/api";
import { createState } from "../web/features/state";
import { createPersonalSession } from "../web/features/state/account";
import { createOptimisticWaits } from "../web/features/waits/optimistic";
import { watch } from "../web/lib/cell.svelte";
import { keepEqual } from "../web/lib/keep";

const book = (id: string, more: object = {}) => ({
  id,
  title: `Sala ${id}`,
  read_id: 1,
  last_human_id: 1,
  last_agent_id: 0,
  updated_at: 1,
  ...more,
});
const wait = (ref: string, text = "?") => ({
  book_id: "a",
  thread: "t1",
  ref,
  text,
  ts: 1,
});
const answer = (more: object = {}) =>
  structuredClone({
    email: "ana@x.test",
    name: "Ana",
    books: [book("a"), book("b")],
    folders: [{ id: "f", name: "Pasta" }],
    waits: [wait("m7"), wait("ut1")],
    counts: { a: { t1: 1 } },
    flags: {},
    people: [{ email: "bia@x.test", name: "Bia" }],
    v: "1",
    ...more,
  }) as unknown as MeResult;
const flush = async () => {
  for (let i = 0; i < 4; i++) await Promise.resolve();
};
function account() {
  const waits = createOptimisticWaits();
  const module = createState({ waits });
  let next = answer();
  const told: string[] = [];
  const personal = createPersonalSession(
    { me: async () => structuredClone(next) } as unknown as HomeApi,
    {
      waits,
      changes: module.changes,
      facts: module.drawn,
      onServer: module.setMe,
      onMe: () => told.push("me"),
    },
  );
  personal.answered.on(() => told.push("answered"));
  return {
    personal,
    module,
    waits,
    told,
    async read(me = next) {
      next = me;
      await personal.refresh();
      await flush();
    },
  };
}

test("the same answer: every owner hears it, and no reader of the account or of the facts runs again", async () => {
  const { personal, module, told, read } = account();
  await read();
  const runs: string[] = [];
  const stops = [
    watch(
      () => personal.me.current,
      () => runs.push("me"),
    ),
    watch(
      () => module.drawn.current,
      () => runs.push("facts"),
    ),
    watch(
      () => personal.server.current,
      () => runs.push("server"),
    ),
  ];
  await flush();
  const was = personal.peek();
  expect(runs.sort()).toEqual(["facts", "me", "server"]);
  runs.length = told.length = 0;
  await read(answer());
  expect(told).toEqual(["answered", "me"]);
  expect(runs).toEqual([]);
  expect(personal.peek()).toBe(was);
  await read(answer({ name: "Ana Maria" }));
  expect(runs.sort()).toEqual(["facts", "me", "server"]);
  for (const stop of stops) stop();
  personal.dispose();
});

test("one room changed and came first: it is new, and all the rest keeps its object", async () => {
  const { personal, read } = account();
  await read();
  const was = personal.peek()!;
  await read(answer({ books: [book("b", { updated_at: 9 }), book("a")] }));
  const me = personal.peek()!;
  expect(me.books.map((one) => [one.id, one.updated_at])).toEqual([
    ["b", 9],
    ["a", 1],
  ]);
  expect(me.books[1]).toBe(was.books[0]!);
  expect(me.books[0]).not.toBe(was.books[1]!);
  expect(me.waits).toBe(was.waits);
  expect(me.counts).toBe(was.counts);
  expect(me.people).toBe(was.people);
  personal.dispose();
});

test("the same answer still ends what you resolved before that read", async () => {
  const { personal, waits, read } = account();
  await read();
  const child = waits.hide((one) => one.ref === "m7");
  expect(personal.peek()!.waits.map((one) => one.ref)).toEqual(["ut1"]);
  child.settle("ok");
  await read(answer());
  expect(personal.peek()!.waits.map((one) => one.ref)).toEqual(["m7", "ut1"]);
  personal.dispose();
});

test("the same answer after the saved copy is the server's", async () => {
  const { personal, module, read } = account();
  personal.seed(answer());
  const saved = personal.server.peek()!;
  expect(module.accountKnown()).toBe(false);
  await read(answer());
  expect(module.accountKnown()).toBe(true);
  expect(personal.state.peek().fromCopy).toBe(false);
  expect(personal.server.peek()).not.toBe(saved);
  expect(personal.server.peek()!.books).toBe(saved.books);
  personal.dispose();
});

test("keepEqual gives what `next` says, and keeps only what is equal", () => {
  const key = (item: unknown) => (item as { id?: string } | null)?.id;
  const cases: [unknown, unknown][] = [
    [{ a: 1 }, { a: 1, b: undefined }],
    [{ a: 1, b: undefined }, { a: 1 }],
    [{ a: undefined }, { b: undefined }],
    [
      [1, 2, 3],
      [1, 2],
    ],
    [
      [1, 2],
      [1, 2, 3],
    ],
    [{ 0: "x" }, ["x"]],
    [[], {}],
    [null, {}],
    [{}, null],
    [{ a: null }, { a: {} }],
    [
      [{ id: "1" }, { id: "2" }],
      [{ id: "2" }, { id: "1" }],
    ],
    [
      [{ id: "1", n: 1 }],
      [
        { id: "1", n: 1 },
        { id: "1", n: 1 },
      ],
    ],
    [
      [
        { id: "1", n: 1 },
        { id: "1", n: 2 },
      ],
      [
        { id: "1", n: 1 },
        { id: "1", n: 2 },
      ],
    ],
  ];
  for (const [was, next] of cases) {
    const before = structuredClone([was, next]);
    expect(keepEqual(was, next, key)).toStrictEqual(next);
    expect([was, next]).toStrictEqual(before);
  }
  const was = { list: [{ id: "1", deep: { n: [1] } }], n: 1 };
  expect(keepEqual(was, structuredClone(was), key)).toBe(was);
});
