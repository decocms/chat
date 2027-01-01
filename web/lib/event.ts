/**
 * Something that happened, told at once to those who asked, in the order in which they asked.
 *
 * It is not a value: nothing is kept, there is no call when you start to listen, and nobody can ask it what is so now
 * (that is a cell or a `computed`, lib/cell.svelte.ts). Its owner changes all of its own state first and then tells, so
 * a listener reads the new state everywhere. Use one only when a listener must act on each occurrence, or before the
 * owner's next line runs. When the owner knows whom to tell, a call is better than an event.
 *
 * - Told while telling (a listener that causes another one): the second waits until everyone heard the first, so all
 *   hear both in the same order.
 * - A listener that ended, also during the telling, is not called again. One that starts during it hears the next one.
 * - A listener that throws does not stop the others: its error is thrown to the teller at the end.
 */
export type Occurrence<T> = {
  /** Returns what ends it. */
  on(listener: (what: T) => void): () => void;
};

export function createEvent<T>(): Occurrence<T> & { tell(what: T): void } {
  const listeners = new Set<{ hear: (what: T) => void }>();
  const waiting: T[] = [];
  let telling = false;
  return {
    on(hear) {
      const listener = { hear };
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    tell(what) {
      waiting.push(what);
      if (telling) return;
      telling = true;
      const errors: unknown[] = [];
      while (waiting.length) {
        const next = waiting.shift()!;
        for (const listener of [...listeners]) {
          if (!listeners.has(listener)) continue;
          try {
            listener.hear(next);
          } catch (error) {
            errors.push(error);
          }
        }
      }
      telling = false;
      if (errors.length) throw errors[0];
    },
  };
}
