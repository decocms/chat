import { untrack } from "svelte";

/**
 * One immutable value with one owner: a session (`session.ts`) writes it, components read `current`.
 *
 * It does what a `writable` did for a session, with two differences to know when you move one here:
 * - Only `current` makes the reader run again. `peek()` and `update()` never do, also inside an `$effect`: a session's
 *   method that reads its own state must not subscribe the effect that called it.
 * - The same object again is no change. Give a new object, as `{ ...state, saving: true }`.
 *
 * It has no `subscribe`: a value that code outside components listens to, at once and in order, is not for a cell.
 */
export function createCell<T>(initial: T) {
  let value = $state.raw(initial);
  const peek = () => untrack(() => value);
  return {
    get current() {
      return value;
    },
    peek,
    set(next: T) {
      value = next;
    },
    update(change: (value: T) => T) {
      value = change(peek());
    },
  };
}
export type Cell<T> = ReturnType<typeof createCell<T>>;
