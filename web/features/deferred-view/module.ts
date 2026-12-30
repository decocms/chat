import { get, writable } from "svelte/store";
import { clientClock, type ClientClock } from "../../lib/client/clock";
import { isStaleChunk, reloadForNewBuild } from "./staleBuild";

export type DeferredModuleState<T> =
  | { phase: "idle" | "loading" | "error"; component: null }
  | { phase: "ready"; component: T };

/** The module is requested only by an actual view intent. A settled component
 * has stable identity across parent store updates and later pane visits.
 * Imports cannot be aborted; deadline/disposal fences ignore late completion. */
export function createDeferredModule<T>(
  load: () => Promise<T>,
  options: {
    current(): boolean;
    clock?: ClientClock;
    timeoutMs?: number;
    /** A chunk of an older deploy did not load: true when it reloads the page. */
    onStale?: () => boolean;
    /** The view, when its code is already here (preloaded.ts): the module starts ready. */
    ready?: T;
  },
) {
  const onStale = options.onStale ?? (() => reloadForNewBuild());
  const state = writable<DeferredModuleState<T>>(
    options.ready !== undefined
      ? { phase: "ready", component: options.ready }
      : { phase: "idle", component: null },
  );
  const clock = options.clock ?? clientClock,
    timeoutMs = options.timeoutMs ?? 20_000;
  let current = options.current,
    active = true,
    generation = 0;
  let timer: unknown | null = null,
    pending: Promise<void> | null = null;
  const clear = () => {
    if (timer !== null) clock.cancel(timer);
    timer = null;
  };
  function start() {
    if (!active || !current()) return pending;
    const ticket = ++generation;
    const owns = () => active && generation === ticket;
    state.set({ phase: "loading", component: null });
    // Store subscribers may synchronously dispose this owner during publication.
    // Do not allocate a fresh timer/import after that invalidation.
    if (!owns() || !current()) return pending;
    timer = clock.schedule(() => {
      if (!owns()) return;
      timer = null;
      pending = null;
      generation++;
      if (current()) state.set({ phase: "error", component: null });
    }, timeoutMs);
    pending = Promise.resolve()
      .then(async () => {
        if (!owns()) return;
        if (!current()) {
          clear();
          pending = null;
          return;
        }
        const component = await load();
        if (!owns()) return;
        clear();
        pending = null;
        if (current()) state.set({ phase: "ready", component });
      })
      .catch((error: unknown) => {
        if (!owns()) return;
        clear();
        pending = null;
        if (!current()) return;
        // A chunk from an older deploy: a retry asks for the same missing file, so reload once (staleBuild).
        if (isStaleChunk(error) && onStale()) return;
        state.set({ phase: "error", component: null });
      });
    return pending;
  }
  return {
    state,
    ensure() {
      return get(state).phase === "idle" ? start() : pending;
    },
    retry() {
      return get(state).phase === "error" ? start() : pending;
    },
    dispose() {
      active = false;
      generation++;
      clear();
      pending = null;
      // A pending import must not retain the departed room/account via
      // the ownership predicate while its transport completes independently.
      current = () => false;
    },
  };
}
