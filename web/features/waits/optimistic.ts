import { writable } from "svelte/store";
import type { MeResult } from "../../../shared/schemas";
type Wait = MeResult["waits"][number];
/**
 * Optimistic waits: what waits on you (the orange message, the red number, the Inbox row) goes at once when you act
 * on it (mark the room read, reply to it, answer its buttons), before the server answers. Each `hide` takes the waits
 * that match it now (only those: a wait that comes later stays) out of /api/me's copy. An answered (ok) hide stays
 * until an /api/me read that began after the answer (that copy is the truth), or WAITS_CONFIRM_MS; a refused or lost
 * one is rolled back, so the waits come back.
 */
export const WAITS_CONFIRM_MS = 10_000;
export type WaitsClock = {
  schedule(fn: () => void, ms: number): unknown;
  cancel(handle: unknown): void;
};
export type WaitsHandle = { confirm(): void; rollback(): void };
const keyOf = (wait: Pick<Wait, "book_id" | "ref">) =>
  `${wait.book_id}/${wait.ref}`;
type Entry = { keys: Set<string>; acked: number | null; timer?: unknown };
export function createOptimisticWaits(
  clock: WaitsClock = {
    schedule: (fn, ms) => setTimeout(fn, ms),
    cancel: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  },
) {
  const entries = new Set<Entry>();
  const version = writable(0);
  let sequence = 0,
    source: () => readonly Wait[] = () => [];
  const publish = () => version.update((value) => value + 1);
  function drop(entry: Entry) {
    if (!entries.delete(entry)) return false;
    if (entry.timer !== undefined) clock.cancel(entry.timer);
    return true;
  }
  const none: WaitsHandle = { confirm() {}, rollback() {} };
  return {
    subscribe: version.subscribe,
    /** Where the server's waits are read from (the personal session). */
    source(read: () => readonly Wait[]) {
      source = read;
    },
    /** Hides the waits that match now. Nothing matches: a handle that does nothing. */
    hide(match: (wait: Wait) => boolean): WaitsHandle {
      const keys = new Set(source().filter(match).map(keyOf));
      if (!keys.size) return none;
      const entry: Entry = { keys, acked: null };
      entries.add(entry);
      publish();
      return {
        confirm() {
          if (!entries.has(entry) || entry.acked !== null) return;
          entry.acked = ++sequence;
          entry.timer = clock.schedule(() => {
            if (drop(entry)) publish();
          }, WAITS_CONFIRM_MS);
        },
        rollback() {
          // The server said ok: its copy settles it, not this tab.
          if (entry.acked === null && drop(entry)) publish();
        },
      };
    },
    /** A mark taken when an /api/me read begins: `settle(mark)` with its answer ends the hides answered before. */
    mark: () => sequence,
    settle(mark: number) {
      let changed = false;
      for (const entry of [...entries])
        if (entry.acked !== null && entry.acked <= mark)
          changed = drop(entry) || changed;
      if (changed) publish();
    },
    /** The waits as drawn: the server's copy without the hidden ones. */
    apply<T extends Pick<Wait, "book_id" | "ref">>(waits: readonly T[]): T[] {
      if (!entries.size) return waits as T[];
      const hidden = new Set([...entries].flatMap((entry) => [...entry.keys]));
      return waits.filter((wait) => !hidden.has(keyOf(wait)));
    },
    clear() {
      for (const entry of [...entries]) drop(entry);
      publish();
    },
  };
}
export type OptimisticWaits = ReturnType<typeof createOptimisticWaits>;
/** The app's one overlay: the personal session draws /api/me's waits through it. */
export const optimisticWaits = createOptimisticWaits();
