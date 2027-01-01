import { get, writable } from "svelte/store";
import { HomeFailure } from "../home/api";
import type { BrowserApplicationServices } from "./browser";
import { threadKey } from "./threadInbox";

/** Opening a pinned room's list again within this time shows what it has: at most one read per this time for all
 *  the pinned rooms together, failures included. */
export const PINNED_FRESH_MS = 30_000;

export type PinnedThreadsSnapshot = {
  /** The threads that the last read listed (`${room}/${thread}`). Their heads are in the state module's one thread
   *  map, as every list's (threadInbox.ts `inboxThreadRows`). */
  keys: ReadonlySet<string>;
  phase: "idle" | "loading" | "ready" | "error";
};

/** The threads behind the hover lists of the rooms pinned on the rail (PinnedRooms): your threads of every room,
 *  read once (GET /api/inbox/threads?via=pins, the whole list: one indexed D1 read, no room wakes up) into the state
 *  module's thread map, and cut per room by the list. What it has stays on screen while a new read is on its way, or
 *  fails. */
export function createPinnedThreads(
  services: Pick<
    BrowserApplicationServices,
    "active" | "personal" | "actions" | "stateModule"
  >,
  now: () => number = Date.now,
) {
  const state = writable<PinnedThreadsSnapshot>({
    keys: new Set(),
    phase: "idle",
  });
  let at = -Infinity,
    account = -1,
    ticket = 0;
  return {
    state,
    /** A list opened (`again`: the person asked to try again; `via` "folder": the star opened the folder). */
    async read(again = false, via: "pins" | "folder" = "pins") {
      if (!services.active()) return;
      const revision = services.personal.state.peek().identityRevision;
      if (revision !== account) {
        account = revision;
        at = -Infinity;
        state.set({ keys: new Set(), phase: "idle" });
      }
      if (!again && now() - at < PINNED_FRESH_MS) return;
      at = now();
      const mine = ++ticket;
      const owns = () =>
        mine === ticket &&
        services.active() &&
        services.personal.state.peek().identityRevision === revision;
      state.update((value) => ({ ...value, phase: "loading" }));
      try {
        const { threads } = await services.personal.api.inboxThreads(
          undefined,
          undefined,
          via,
        );
        if (!owns()) return;
        services.stateModule.setThreads(threads);
        state.set({ keys: new Set(threads.map(threadKey)), phase: "ready" });
      } catch (error) {
        if (!owns()) return;
        if (error instanceof HomeFailure && error.status === 401)
          services.actions.sessionLost();
        else state.update((value) => ({ ...value, phase: "error" }));
      }
    },
  };
}
export type PinnedThreads = ReturnType<typeof createPinnedThreads>;
