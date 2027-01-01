// The actions on your rooms, in the order that their readers depend on: what is pending at each request and each
// answer, and a second change of your rail's folders that waits for its turn. Two at once would lose the second one.
// The same steps passed when the session was a Svelte store.
//   bun test scripts/rooms-order.test.ts
import { expect, test } from "bun:test";
import type { MeResult } from "../shared/schemas";
import { createCell, type Reading } from "../web/lib/cell.svelte";
import { createEvent } from "../web/lib/event";
import { createAppNavigationSession } from "../web/features/app-navigation/controller";
import type { PersonalSession } from "../web/features/home/personal";
import { createRoomsSession } from "../web/features/rooms/session";

const now = <T>(state: Reading<T>) => state.peek();
const settle = async () => {
  for (let i = 0; i < 40; i++) await Promise.resolve();
};
const account = (tint: string, name = "Vendas") =>
  ({
    email: "ana@example.test",
    books: [
      { id: "a", title: "A", members: "", rail_folder: "f" },
      { id: "b", title: "B", members: "", rail_folder: "f" },
    ],
    folders: [{ id: "f", name, tint }],
    waits: [],
  }) as unknown as MeResult;

function app() {
  const log: unknown[] = [],
    replies: { yes(): void; no(error: unknown): void }[] = [],
    me = createCell<{ me: MeResult | null }>({ me: account("blue") }),
    answered = createEvent<MeResult | null>();
  const pending = () => Object.keys(now(rooms.state).pending);
  const ask = (what: string) => {
    log.push([what, pending()]);
    return new Promise((yes, no) =>
      replies.push({ yes: () => yes({ ok: true }), no }),
    );
  };
  const personal = {
    state: me,
    server: { peek: () => me.peek().me },
    answered,
    identified: createEvent(),
    identity: () => ({ account: "", revision: 1 }),
    invalidate: () => log.push(["old account copy", pending()]),
    refresh: async () => {},
    api: {
      railFolder: (id: string, patch: { tint: string }) =>
        ask(`folder ${id} ${patch.tint}`),
      tint: (id: string, tint: string) => ask(`tint ${id} ${tint}`),
    },
  } as unknown as PersonalSession;
  const clock = { now: () => 0, schedule: () => 0, cancel() {} };
  const rooms = createRoomsSession(
    personal,
    { hold: () => ({ settle() {} }) } as never,
    clock,
  );
  const navigation = createAppNavigationSession(
    personal,
    rooms,
    { navigate() {}, home() {}, archived() {} },
    clock,
  );
  return {
    log,
    rooms,
    navigation,
    pending,
    reply: () => replies.shift()!,
    /** /api/me answers: the sessions that wait for it act on it, one after the other. */
    answer(next: MeResult) {
      me.set({ me: next });
      answered.tell(next);
      log.push(["answered", pending()]);
    },
  };
}

test("a second change of a folder waits until /api/me shows the first", async () => {
  const a = app();
  a.navigation.colorFolder("f", "green");
  a.navigation.colorFolder("f", "pink");
  await settle();
  expect(a.log).toEqual([["folder f green", ["folder:f"]]]);
  a.reply().yes();
  await settle();
  expect(a.log.splice(0)).toEqual([
    ["folder f green", ["folder:f"]],
    ["old account copy", ["folder:f"]],
  ]);
  a.answer(account("blue"));
  await settle();
  a.answer(account("green"));
  await settle();
  expect(a.log).toEqual([
    ["answered", ["folder:f"]],
    ["answered", []],
    ["folder f pink", ["folder:f"]],
  ]);
  a.navigation.dispose();
  a.rooms.dispose();
});

test("a refused change gives the turn to the next one, and its issue goes when the next one starts", async () => {
  const a = app();
  a.navigation.colorFolder("f", "green");
  a.navigation.colorFolder("f", "pink");
  await settle();
  a.reply().no(new Error("no"));
  // The next turn is a few microtasks away: what is there before it starts.
  await settle();
  expect(a.log).toEqual([
    ["folder f green", ["folder:f"]],
    ["folder f pink", ["folder:f"]],
  ]);
  expect(now(a.rooms.state).issues).toEqual({});
  a.navigation.dispose();
  a.rooms.dispose();
});

test("a turn that waits goes on when the session is emptied", async () => {
  const a = app();
  a.navigation.colorFolder("f", "green");
  a.navigation.colorFolder("f", "pink");
  await settle();
  a.rooms.reset();
  expect(a.pending()).toEqual([]);
  await settle();
  expect(a.log.at(-1)).toEqual(["folder f pink", ["folder:f"]]);
  a.navigation.dispose();
  a.rooms.dispose();
});

test("an action: pending before its request, one at a time, and its issue stays until the next one", async () => {
  const a = app();
  void a.rooms.tint("a", "green");
  void a.rooms.tint("a", "pink");
  await settle();
  a.reply().no(new Error("no"));
  await settle();
  expect(a.log).toEqual([["tint a green", ["tint:a"]]]);
  expect(now(a.rooms.state)).toEqual({
    pending: {},
    issues: { "tint:a": "no" },
  });
  void a.rooms.tint("a", "pink");
  expect(now(a.rooms.state)).toEqual({
    pending: { "tint:a": true },
    issues: {},
  });
  a.navigation.dispose();
  a.rooms.dispose();
});
