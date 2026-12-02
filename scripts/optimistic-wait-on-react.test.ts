// Reacting to a message that waits on you hides its wait at once (web/features/chat/optimisticReactions.ts); a failed
// react brings it back, and taking a reaction off shows nothing again.
import { expect, test } from "bun:test";
import type { CommandOutcome } from "../shared/commands";
import type { MeResult } from "../shared/schemas";
import { createOptimisticReactions } from "../web/features/chat/optimisticReactions";
import { createOptimisticWaits } from "../web/features/waits/optimistic";

type Wait = MeResult["waits"][number];
const wait = (book_id: string, ref: string) =>
  ({ book_id, ref, thread: "main" }) as unknown as Wait;
const clock = { schedule: () => 0, cancel: () => {} };
function harness() {
  const waits = createOptimisticWaits(clock);
  const server = [wait("r1", "m5"), wait("r1", "m6"), wait("r2", "m5")];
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

test("adding a reaction hides that message's wait at once and keeps it hidden on ok", async () => {
  const h = harness();
  const d = deferred();
  h.reactions.toggle(
    "r1",
    { id: 5, reactions: {} },
    "👍",
    "me@x",
    () => d.promise,
  );
  expect(h.shown()).toEqual(["r1/m6", "r2/m5"]);
  d.resolve({ ok: true } as CommandOutcome);
  await d.promise;
  expect(h.shown()).toEqual(["r1/m6", "r2/m5"]);
});

test("a refused reaction brings the wait back", async () => {
  const h = harness();
  const d = deferred();
  h.reactions.toggle(
    "r1",
    { id: 5, reactions: {} },
    "👍",
    "me@x",
    () => d.promise,
  );
  d.resolve({ ok: false } as CommandOutcome);
  await d.promise;
  await Promise.resolve();
  expect(h.shown()).toEqual(["r1/m5", "r1/m6", "r2/m5"]);
});

test("removing a reaction hides nothing", () => {
  const h = harness();
  h.reactions.toggle(
    "r1",
    { id: 5, reactions: { "👍": ["me@x"] } },
    "👍",
    "me@x",
    () => new Promise(() => {}),
  );
  expect(h.shown()).toEqual(["r1/m5", "r1/m6", "r2/m5"]);
});
