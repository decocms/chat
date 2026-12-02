// Reacting to a message hides, in the same transaction, what it answers on the server (src/book.ts reactedHere): its
// ask and the routed replies of its thread. A refused react brings them back; taking a reaction off hides nothing.
import { expect, test } from "bun:test";
import type { CommandOutcome } from "../shared/commands";
import type { MeResult } from "../shared/schemas";
import { createOptimisticReactions } from "../web/features/chat/optimisticReactions";
import { createOptimisticWaits } from "../web/features/waits/optimistic";

type Wait = MeResult["waits"][number];
const wait = (book_id: string, ref: string, thread = "main") =>
  ({ book_id, ref, thread }) as unknown as Wait;
const clock = { schedule: () => 0, cancel: () => {} };
function harness() {
  const waits = createOptimisticWaits(clock);
  const server = [
    wait("r1", "m5"),
    wait("r1", "m6"),
    wait("r1", "r2"),
    wait("r1", "r3", "other"),
    wait("r2", "m5"),
  ];
  waits.source(() => server);
  const reactions = createOptimisticReactions(clock, waits);
  return {
    waits,
    reactions,
    shown: () => waits.apply(server).map((w) => `${w.book_id}/${w.ref}`),
  };
}
const deferred = () => {
  let resolve!: (value: CommandOutcome) => void;
  const promise = new Promise<CommandOutcome>((r) => (resolve = r));
  return { promise, resolve };
};
const settle = async () => {
  for (let i = 0; i < 4; i++) await Promise.resolve();
};
const message = (reactions: Record<string, string[]>) => ({
  id: 5,
  thread: "main",
  reactions,
});

test("adding a reaction hides the message's wait and its thread's routed replies, and keeps them on ok", async () => {
  const h = harness();
  const d = deferred();
  h.reactions.toggle("r1", message({}), "👍", "me@x", () => d.promise);
  expect(h.shown()).toEqual(["r1/m6", "r1/r3", "r2/m5"]);
  d.resolve({ ok: true });
  await settle();
  expect(h.shown()).toEqual(["r1/m6", "r1/r3", "r2/m5"]);
});

test("a refused reaction brings them back", async () => {
  const h = harness();
  const d = deferred();
  h.reactions.toggle("r1", message({}), "👍", "me@x", () => d.promise);
  d.resolve({ ok: false, error: "blocked" });
  await settle();
  expect(h.shown()).toEqual(["r1/m5", "r1/m6", "r1/r2", "r1/r3", "r2/m5"]);
});

test("removing a reaction hides nothing", () => {
  const h = harness();
  h.reactions.toggle(
    "r1",
    message({ "👍": ["me@x"] }),
    "👍",
    "me@x",
    () => new Promise(() => {}),
  );
  expect(h.shown()).toEqual(["r1/m5", "r1/m6", "r1/r2", "r1/r3", "r2/m5"]);
});

test("add then remove before the answer: the hide follows the add's outcome, not a stale confirm", async () => {
  const h = harness();
  const replies = [deferred(), deferred()];
  let n = 0;
  const request = () => replies[n++].promise;
  h.reactions.toggle("r1", message({}), "👍", "me@x", request);
  h.reactions.toggle("r1", message({ "👍": ["me@x"] }), "👍", "me@x", request);
  replies[0].resolve({ ok: false, error: "blocked" });
  await settle();
  // The add was refused: nothing was answered, so the waits are back and no second toggle goes.
  expect(n).toBe(1);
  expect(h.shown()).toEqual(["r1/m5", "r1/m6", "r1/r2", "r1/r3", "r2/m5"]);
});
