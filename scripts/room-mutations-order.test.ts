// A change of a thread: what is drawn and what its error says, at each moment that somebody else is called. The same
// steps passed when the error was a Svelte store.
//   bun test scripts/room-mutations-order.test.ts
import { expect, test } from "bun:test";
import type { Room } from "../shared/room";
import type { RequestRoomCommand } from "../web/app/roomConnection";
import type { Reading } from "../web/lib/cell.svelte";
import { createRoomMutations } from "../web/features/room-sidebar/session";

const now = <T>(state: Reading<T>) => state.peek();
const me = "ana@example.test";
const room = (title = "Plano", members = [me]) =>
  ({
    id: "room",
    me,
    members,
    epics: [{ id: "t1", title, status: "todo", done: false }],
    suggestions: [],
  }) as unknown as Room;
const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

function open() {
  const log: unknown[] = [],
    answers: ((answer: { ok: boolean; error?: string }) => void)[] = [];
  const look = () => {
    const { phase, error } = now(owner.state);
    return [owner.drawn(room().epics[0]!).title, phase, error];
  };
  const owner = createRoomMutations(
    me,
    "room",
    { schedule: () => 0, cancel() {} },
    () => ({ settle: (how) => log.push(["account", how, ...look()]) }),
  );
  const request = (() => {
    log.push(["request", ...look()]);
    return new Promise((done) => answers.push(done as never));
  }) as unknown as RequestRoomCommand;
  owner.sync(room(), request);
  return {
    log,
    look,
    owner,
    request,
    answer: (answer: { ok: boolean; error?: string }) =>
      answers.shift()!(answer),
    rename: (title: string) =>
      owner.edit({ t: "epic.rename", id: "t1", title } as never),
  };
}

test("a refused change is rolled back before its error shows, and the next change takes the error away", async () => {
  const a = open();
  const first = a.rename("Novo");
  a.answer({ ok: false, error: "no" });
  expect(await first).toBe(false);
  a.log.push(["after", ...a.look()]);
  void a.rename("Outro");
  a.answer({ ok: true });
  await settle();
  expect(a.log).toEqual([
    ["request", "Novo", "idle", ""],
    ["account", "refused", "Plano", "idle", ""],
    ["after", "Plano", "error", "no"],
    ["request", "Outro", "idle", ""],
    ["account", "ok", "Outro", "idle", ""],
  ]);
  a.owner.dispose();
});

test("an error goes when you are out of the room, and none comes after the end", async () => {
  const a = open();
  const first = a.rename("Novo");
  a.answer({ ok: false, error: "no" });
  await first;
  a.owner.sync(room("Plano", []), a.request);
  expect(a.look()).toEqual(["Plano", "idle", ""]);
  a.owner.sync(room(), a.request);
  const second = a.rename("Novo");
  a.owner.dispose();
  a.answer({ ok: false, error: "no" });
  expect(await second).toBe(false);
  expect(a.look()).toEqual(["Plano", "idle", ""]);
});
