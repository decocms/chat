import { writable } from "svelte/store";
import { clientClock, type ClientClock } from "../../lib/client/clock";
/**
 * The one optimistic primitive. Every action that changes the screen before the server answers (a hidden wait, a
 * reaction chip, a room marked read, a dismissed agent ask) goes through it the same way:
 *
 * - its answer is classified once: `ok` (done), `refused` (surely not done) or `lost` (maybe done: a timeout, a drop);
 * - `refused` rolls back at once; `ok` and `lost` keep what is drawn until the server's copy confirms it (a copy that
 *   satisfies the overlay's predicate, or a read that began after the answer), with CONFIRM_MS only as a backstop;
 * - the child ops of one action (a reaction and the wait it answers, a read and its waits) are one transaction, so
 *   they settle together.
 */
export type Outcome = "ok" | "refused" | "lost";
export type Clock = ClientClock;
export const systemClock: Clock = clientClock;
/** How long an answered (or lost) change stays drawn without the server's copy confirming it. */
export const CONFIRM_MS = 10_000;
/** Errors that say the answer was lost, not that the change was refused: it may have run. */
const LOST = new Set([
  "timeout",
  "disconnected",
  "server error",
  "unconfirmed",
  "network",
  "failed",
]);
/** HTTP statuses that surely changed nothing. */
const REFUSED_STATUS = new Set([400, 401, 403, 429]);
/** The one classification: a command outcome ({ok, error}) or what a request threw. */
export function classify(answer: unknown): Outcome {
  if (answer && typeof answer === "object" && "ok" in answer) {
    const { ok, error } = answer as { ok: boolean; error?: string };
    return ok ? "ok" : LOST.has(error ?? "") ? "lost" : "refused";
  }
  const { status, message } = (answer ?? {}) as {
    status?: unknown;
    message?: unknown;
  };
  // Not sent at all (no connection), or an HTTP status that changed nothing.
  return message === "offline" ||
    (typeof status === "number" && REFUSED_STATUS.has(status))
    ? "refused"
    : "lost";
}
/** Sends and classifies. A send that throws before it starts sent nothing: refused. */
export async function attempt<A>(
  send: () => A | Promise<A>,
): Promise<{ outcome: Outcome; answer?: A; error?: unknown }> {
  let pending: A | Promise<A>;
  try {
    pending = send();
  } catch (error) {
    return { outcome: "refused", error };
  }
  try {
    const answer = await pending;
    return { outcome: classify(answer), answer };
  } catch (error) {
    return { outcome: classify(error), error };
  }
}
/** One part of an action: settled with the action's outcome. */
export type Child = { settle(outcome: Outcome): void };
/** A child that does nothing (an action with nothing to hide). */
export const noChild: Child = { settle() {} };
/** A child that only undoes something when the action is refused (a local mark, like a room's read dot). */
export const undo = (fn: () => void): Child => ({
  settle: (outcome) => {
    if (outcome === "refused") fn();
  },
});
/** The child ops of one action, settled together (once). */
export function transaction(...children: (Child | undefined)[]) {
  let settled: Outcome | null = null;
  const list = children.filter((child): child is Child => !!child);
  return {
    add(child: Child) {
      if (settled) child.settle(settled);
      else list.push(child);
      return child;
    },
    settle(outcome: Outcome) {
      if (settled) return;
      settled = outcome;
      for (const child of list) child.settle(outcome);
    },
  };
}
export type Transaction = ReturnType<typeof transaction>;
type Entry<V> = { value: V; acked: number | null; timer?: unknown };
/**
 * Values drawn over the server's copy. `add` puts one in (a child op); a refused one goes, an answered (or lost) one
 * stays until `confirmed(value)` (the server's copy says the same) or a read marked after its answer (`sync(mark)`).
 */
export function createOverlay<V>(
  options: { clock?: Clock; confirmed?: (value: V) => boolean } = {},
) {
  const clock = options.clock ?? systemClock;
  const entries = new Set<Entry<V>>();
  const version = writable(0);
  let sequence = 0;
  const publish = () => version.update((value) => value + 1);
  function drop(entry: Entry<V>) {
    if (!entries.delete(entry)) return false;
    if (entry.timer !== undefined) clock.cancel(entry.timer);
    return true;
  }
  const done = (entry: Entry<V>, mark: number) =>
    entry.acked !== null &&
    (entry.acked <= mark || !!options.confirmed?.(entry.value));
  return {
    subscribe: version.subscribe,
    /** The values drawn, oldest first. */
    values: () => [...entries].map((entry) => entry.value),
    add(value: V): Child {
      const entry: Entry<V> = { value, acked: null };
      entries.add(entry);
      publish();
      return {
        settle(outcome) {
          if (!entries.has(entry) || entry.acked !== null) return;
          if (outcome === "refused") {
            drop(entry);
          } else {
            entry.acked = ++sequence;
            if (options.confirmed?.(value)) drop(entry);
            else
              entry.timer = clock.schedule(() => {
                if (drop(entry)) publish();
              }, CONFIRM_MS);
          }
          publish();
        },
      };
    },
    /** A value was changed in place (a coalesced click): draw again. */
    touch: publish,
    /** A mark taken when a server read begins: `sync(mark)` with its answer ends the entries answered before. */
    mark: () => sequence,
    /** The server's copy changed: answered entries it confirms (or that a read marked after them settles) go. */
    sync(mark = -1) {
      let changed = false;
      for (const entry of [...entries])
        if (done(entry, mark)) changed = drop(entry) || changed;
      if (changed) publish();
    },
    clear() {
      for (const entry of [...entries]) drop(entry);
      publish();
    },
  };
}
export type Overlay<V> = ReturnType<typeof createOverlay<V>>;
