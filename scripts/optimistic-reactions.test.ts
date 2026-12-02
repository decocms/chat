// Optimistic reactions (web/features/chat/optimisticReactions.ts): a toggle shows at once, the room's event confirms
// it, a refusal rolls it back, and fast toggles end where the last click was without a second toggle in the room.
import { expect, test } from "bun:test";
import { get } from "svelte/store";
import { createOptimisticReactions } from "../web/features/chat/optimisticReactions";
import { CONFIRM_MS } from "../web/features/optimistic";
import type { ClientClock as Clock } from "../web/lib/client/clock";
import type { CommandOutcome, RoomCommand } from "../shared/commands";

const ME = "me@test";
function deferred() {
  let resolve!: (value: CommandOutcome) => void,
    reject!: (error: Error) => void;
  const promise = new Promise<CommandOutcome>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function harness() {
  const jobs = new Map<number, { fn: () => void; ms: number }>();
  let next = 0;
  const clock: Clock = {
    schedule: (fn, ms) => {
      jobs.set(++next, { fn, ms });
      return next;
    },
    cancel: (handle) => void jobs.delete(handle as number),
  };
  const overlay = createOptimisticReactions(clock),
    sent: RoomCommand[] = [],
    replies: ReturnType<typeof deferred>[] = [];
  const request = (command: RoomCommand) => {
    sent.push(command);
    const reply = deferred();
    replies.push(reply);
    return reply.promise;
  };
  let server: Record<string, string[]> = { "👍": ["you@test"] };
  const drawn = () =>
    overlay.apply(
      "r",
      [{ id: 7, reactions: server }],
      ME,
      get(overlay).pending,
    )[0].reactions ?? {};
  const click = (emoji = "👍") =>
    overlay.toggle(
      "r",
      { id: 7, thread: "main", reactions: drawn() },
      emoji,
      ME,
      request,
    );
  const event = (reactions: Record<string, string[]>) => {
    server = reactions;
    overlay.sync("r", [{ id: 7, reactions }], ME);
  };
  const fire = (ms: number) => {
    for (const [id, job] of [...jobs])
      if (job.ms === ms) {
        jobs.delete(id);
        job.fn();
      }
  };
  return { overlay, sent, replies, click, event, drawn, fire, jobs };
}
const settle = async () => {
  for (let i = 0; i < 4; i++) await Promise.resolve();
};

test("a toggle shows at once and the room's event confirms it without a second change", async () => {
  const h = harness();
  h.click();
  expect(h.drawn()["👍"]).toEqual(["you@test", ME]);
  expect(h.sent).toEqual([{ t: "react", id: 7, emoji: "👍" }]);
  // The event before the answer: still drawn the same, still pending (the toggle is in flight).
  h.event({ "👍": ["you@test", ME] });
  expect(get(h.overlay).pending.size).toBe(1);
  h.replies[0].resolve({ ok: true });
  await settle();
  expect(get(h.overlay).pending.size).toBe(0);
  expect(h.drawn()["👍"]).toEqual(["you@test", ME]);
  // Taken back: the count goes down at once; the answer and then the event confirm it.
  h.click();
  expect(h.drawn()["👍"]).toEqual(["you@test"]);
  h.replies[1].resolve({ ok: true });
  await settle();
  expect(get(h.overlay).pending.size).toBe(1);
  h.event({ "👍": ["you@test"] });
  expect(get(h.overlay).pending.size).toBe(0);
  expect(h.sent).toHaveLength(2);
});

test("a refused toggle rolls back to the room's copy and marks the chip to shake", async () => {
  const h = harness();
  h.click("🔥");
  expect(h.drawn()["🔥"]).toEqual([ME]);
  h.replies[0].resolve({ ok: false, error: "blocked" });
  await settle();
  expect(h.drawn()["🔥"]).toBeUndefined();
  expect([...get(h.overlay).failed]).toEqual([h.overlay.key("r", 7, "🔥")]);
  h.fire(600);
  expect(get(h.overlay).failed.size).toBe(0);
});

test("a lost toggle stays drawn until the room's copy confirms it or the backstop ends it", async () => {
  for (const lose of [
    (r: ReturnType<typeof deferred>) =>
      r.resolve({ ok: false, error: "disconnected" }),
    (r: ReturnType<typeof deferred>) => r.reject(new Error("network")),
  ]) {
    const h = harness();
    h.click("🔥");
    lose(h.replies[0]);
    await settle();
    expect(h.drawn()["🔥"]).toEqual([ME]);
    expect(get(h.overlay).failed.size).toBe(0);
    h.fire(CONFIRM_MS);
    expect(h.drawn()["🔥"]).toBeUndefined();
  }
});

test("a click after an answered toggle is not undone by the older toggle when the newer is confirmed", async () => {
  const h = harness();
  h.click("🎉");
  h.replies[0].resolve({ ok: true });
  await settle();
  h.click("🎉");
  expect(h.drawn()["🎉"] ?? []).toEqual([]);
  h.replies[1].resolve({ ok: true });
  await settle();
  h.event({ "👍": ["you@test"] });
  expect(get(h.overlay).pending.size).toBe(0);
  expect(h.drawn()["🎉"] ?? []).toEqual([]);
});

test("two fast clicks end where you started and send nothing more; three end on, with two toggles in the room", async () => {
  const h = harness();
  h.click();
  h.click();
  expect(h.drawn()["👍"]).toEqual(["you@test"]);
  expect(h.sent).toHaveLength(1);
  // The first toggle is answered: the room has your 👍, you do not want it, so one more toggle goes.
  h.replies[0].resolve({ ok: true });
  await settle();
  expect(h.sent).toHaveLength(2);
  expect(h.drawn()["👍"]).toEqual(["you@test"]);
  // The room's event of the first toggle does not bring your 👍 back while the second is on its way.
  h.event({ "👍": ["you@test", ME] });
  expect(h.drawn()["👍"]).toEqual(["you@test"]);
  h.replies[1].resolve({ ok: true });
  await settle();
  h.event({ "👍": ["you@test"] });
  expect(get(h.overlay).pending.size).toBe(0);
  expect(h.drawn()["👍"]).toEqual(["you@test"]);

  const t = harness();
  t.click();
  t.click();
  t.click();
  expect(t.drawn()["👍"]).toEqual(["you@test", ME]);
  t.replies[0].resolve({ ok: true });
  await settle();
  // Already where you want it: no second toggle, and the event does not count you twice.
  expect(t.sent).toHaveLength(1);
  t.event({ "👍": ["you@test", ME] });
  expect(t.drawn()["👍"]).toEqual(["you@test", ME]);
  expect(get(t.overlay).pending.size).toBe(0);
});

test("an answered toggle whose event never comes gives the chip back to the room's copy after a while", async () => {
  const h = harness();
  h.click("🎉");
  h.replies[0].resolve({ ok: true });
  await settle();
  expect(h.drawn()["🎉"]).toEqual([ME]);
  h.fire(CONFIRM_MS);
  expect(get(h.overlay).pending.size).toBe(0);
  expect(h.drawn()["🎉"]).toBeUndefined();
});

test("an unsent message (negative id) cannot be reacted to", () => {
  const h = harness();
  h.overlay.toggle(
    "r",
    { id: -1, thread: "main", reactions: {} },
    "👍",
    ME,
    async () => ({
      ok: true,
    }),
  );
  expect(get(h.overlay).pending.size).toBe(0);
});

test("several toggles refused together all shake", async () => {
  const h = harness();
  h.click("👍");
  h.click("🔥");
  h.replies[0].resolve({ ok: false, error: "blocked" });
  h.replies[1].resolve({ ok: false, error: "blocked" });
  await settle();
  expect([...get(h.overlay).failed].sort()).toEqual(
    [h.overlay.key("r", 7, "👍"), h.overlay.key("r", 7, "🔥")].sort(),
  );
});

test("without your email the toggle is the plain room command, with no overlay", () => {
  const h = harness();
  const sent: RoomCommand[] = [];
  h.overlay.toggle(
    "r",
    { id: 7, thread: "main", reactions: {} },
    "👍",
    "",
    async (c) => {
      sent.push(c);
      return { ok: true };
    },
  );
  expect(sent).toEqual([{ t: "react", id: 7, emoji: "👍" }]);
  expect(get(h.overlay).pending.size).toBe(0);
});

test("a request that throws at once rolls back like a refusal", async () => {
  const h = harness();
  h.overlay.toggle(
    "r",
    { id: 7, thread: "main", reactions: {} },
    "👍",
    ME,
    () => {
      throw new TypeError("Invalid room command");
    },
  );
  await settle();
  expect(get(h.overlay).pending.size).toBe(0);
  expect(get(h.overlay).failed.size).toBe(1);
});
