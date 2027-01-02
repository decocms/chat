import { createCell } from "../../lib/cell.svelte";
import { clientClock, type ClientClock } from "../../lib/client/clock";
import { CONFIRM_MS } from "../../../shared/sendMetrics";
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
type Outcome = "ok" | "refused" | "lost";
/** How long an answered (or lost) change stays drawn without the server's copy confirming it (the send metrics read
 *  the same value). */
export { CONFIRM_MS };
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
/** The child ops of one action, settled together (once). */
export function transaction(...children: (Child | undefined)[]) {
  let settled: Outcome | null = null;
  const list = children.filter((child): child is Child => !!child);
  return {
    settle(outcome: Outcome) {
      if (settled) return;
      settled = outcome;
      for (const child of list) child.settle(outcome);
    },
  };
}
type Entry<V> = { value: V; acked: number | null; timer?: unknown };
/**
 * Values drawn over the server's copy. `add` puts one in (a child op); a refused one goes, an answered (or lost) one
 * stays until `confirmed(value)` (the server's copy says the same) or a read marked after its answer (`sync(mark)`).
 *
 * What is drawn is made from `values()` where it is read (a `computed`, a component's `$derived`): the overlay tells
 * nobody, and a read in the tick of a change already has it. `changed` is only for an owner that still copies what it
 * draws into its snapshot (root-room/session.ts): called at once after each change.
 */
export function createOverlay<V>(
  options: {
    clock?: ClientClock;
    confirmed?: (value: V) => boolean;
    changed?: () => void;
  } = {},
) {
  const clock = options.clock ?? clientClock;
  const entries = new Set<Entry<V>>();
  /** The entries change in place: this says that they did. */
  const version = createCell(0);
  let sequence = 0;
  const publish = () => {
    version.update((value) => value + 1);
    options.changed?.();
  };
  const list = () => [...entries].map((entry) => entry.value);
  function drop(entry: Entry<V>) {
    if (!entries.delete(entry)) return false;
    if (entry.timer !== undefined) clock.cancel(entry.timer);
    return true;
  }
  const done = (entry: Entry<V>, mark: number) =>
    entry.acked !== null &&
    (entry.acked <= mark || !!options.confirmed?.(entry.value));
  return {
    /** The values drawn, oldest first. The template, `$derived` or `computed` that reads them runs again when they
     *  change. */
    values() {
      void version.current;
      return list();
    },
    /** The same, for code that only looks: it makes no reader. */
    peek: list,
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
export type Phase = "idle" | "pending" | "error" | "unconfirmed";
/**
 * One action at a time with a phase on screen: `pending` while it goes; `refused` is an `error`; `lost` is
 * `unconfirmed` (it may have run, so it stays busy until reviewed); `ok` stays busy until `confirm()` (the server's
 * copy says it is done) or CONFIRM_MS, then `unconfirmed`.
 */
export function createAction(
  publish: (phase: Phase, error: string) => void,
  clock: ClientClock = clientClock,
  /** false: an unconfirmed action is not kept for review; it is over (a new one may go). */
  review = true,
) {
  let current: symbol | null = null,
    timer: unknown;
  /** Forget it (reviewed, settled, disposed); `null` publishes nothing. */
  function reset(phase: Phase | null = "idle", error = "") {
    current = null;
    if (timer !== undefined) clock.cancel(timer);
    timer = undefined;
    if (phase) publish(phase, error);
  }
  const unconfirmed = (error: string) =>
    review ? publish("unconfirmed", error) : reset("unconfirmed", error);
  return {
    busy: () => current !== null,
    /** Sends; `confirmed` says whether the server's copy already shows it. Returns the classified answer, `own`
     *  false when the action was reset meanwhile. */
    async run<A>(send: () => A | Promise<A>, confirmed = () => false) {
      const me = Symbol();
      current = me;
      publish("pending", "");
      const result = await attempt(send);
      const own = current === me;
      const { outcome, answer, error } = result;
      const message =
        answer && typeof answer === "object" && "error" in answer
          ? String(answer.error)
          : error instanceof Error
            ? error.message
            : "failed";
      if (own && outcome === "refused") reset("error", message);
      else if (own && outcome === "lost") unconfirmed(message);
      else if (own && confirmed()) reset();
      else if (own)
        timer = clock.schedule(() => {
          if (current === me) unconfirmed("unconfirmed");
        }, CONFIRM_MS);
      return { ...result, own };
    },
    /** The server's copy shows it: done. */
    confirm() {
      if (current) reset();
    },
    reset,
  };
}
