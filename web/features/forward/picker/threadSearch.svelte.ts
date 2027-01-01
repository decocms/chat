import type { ForwardDestination } from "../destinations";
import type { ForwardPort } from "../types";

/** Threads of your other rooms: the room search, from 2 characters, a moment after the last key. */
export function createThreadSearch(
  open: () => boolean,
  query: () => string,
  port: () => ForwardPort,
) {
  let threads = $state.raw<readonly ForwardDestination[]>([]),
    searching = $state.raw(false);
  $effect(() => {
    const q = query().trim();
    threads = [];
    if (!open() || q.length < 2) {
      searching = false;
      return;
    }
    searching = true;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      port()
        .search(q, controller.signal)
        .then(
          (found) => {
            if (controller.signal.aborted) return;
            threads = found;
            searching = false;
          },
          () => {
            if (!controller.signal.aborted) searching = false;
          },
        );
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  });
  return {
    get threads() {
      return threads;
    },
    get searching() {
      return searching;
    },
  };
}
