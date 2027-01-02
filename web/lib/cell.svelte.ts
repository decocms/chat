import { untrack } from "svelte";

/** A value now. `current` makes the reader (a template, a `$derived`, an `$effect`) run again when it changes; `peek()`
 *  never does. Both are up to date in the tick of the change: only the readers' next run waits for the flush. */
export type Reading<T> = { readonly current: T; peek(): T };

/**
 * One immutable value with one owner: a session (`session.ts`) writes it, components read `current`.
 *
 * It does what a `writable` did for a session, with two differences to know when you move one here:
 * - Only `current` makes the reader run again. `peek()` and `update()` never do, also inside an `$effect`: a session's
 *   method that reads its own state must not subscribe the effect that called it.
 * - The same object again is no change. Give a new object, as `{ ...state, saving: true }`.
 *
 * It has no `subscribe`. A value that is made from other values is a `computed`. Something that must happen at once
 * and in order is an event (`lib/event.ts`) or a call by its owner. docs/architecture.md, "State in the web app", says
 * which one to use.
 */
export function createCell<T>(initial: T) {
  // The same value two times: `value` is for a plain read, `signal` is for a reader that must run again.
  let value = initial,
    signal = $state.raw(initial);
  const set = (next: T) => {
    // First the signal: it refuses a write from inside a `computed`, and then the value must not change.
    signal = next;
    value = next;
  };
  return {
    get current() {
      return signal;
    },
    peek: () => value,
    set,
    update(change: (value: T) => T) {
      set(change(value));
    },
  };
}

/**
 * A value made from cells and other computed values: what is drawn over the server's copy, a selection of the facts.
 * Nobody pushes it. A read in the tick of a change makes it again from what is there now, so no reader can see half of
 * a change, and there is no order to keep between the values that it reads. With nothing changed, a read gives the same
 * object. `compute` must read its sources with `current` and change nothing.
 */
export function computed<T>(compute: () => T): Reading<T> {
  // The server build of Svelte runs no effect, so there (HTML for a test) each read makes the value.
  let read = compute;
  // Its own root: a `$derived` made while an effect runs (a session made in a component) keeps its last value for ever
  // once that effect is destroyed, and a session's value outlives the component that made it.
  $effect.root(() => {
    const value = $derived.by(compute);
    read = () => value;
  });
  return {
    get current() {
      return read();
    },
    peek: () => untrack(read),
  };
}

/**
 * Runs `run` now, and apart from the reader that asked for it: what it reads makes no reader run again, and it can write
 * cells, which a `computed` or a template cannot do. For what is made when a component first asks for it while it draws
 * (a draft of the composer), never for work that the drawing starts.
 */
export const apart = <T>(run: () => T): T => untrack(run);

/**
 * Runs `run` with the latest value, once per flush, after it changed; and one time at the start. For work outside
 * components that only needs the latest value (draw a presentation again, a read that is due). It can skip values and
 * it is late by a microtask: what must see each change, or must run before the next line, is an event.
 * Returns what ends it.
 */
export function watch<T>(source: () => T, run: (value: T) => void) {
  return $effect.root(() => {
    $effect(() => {
      const latest = source();
      untrack(() => run(latest));
    });
  });
}
