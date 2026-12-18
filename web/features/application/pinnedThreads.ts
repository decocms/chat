import { get, writable } from "svelte/store";
import type { InboxThread } from "../../../shared/schemas";
import { HomeFailure } from "../home/api";
import type { BrowserApplicationServices } from "./browser";

/** Opening a pinned room's list again within this time shows what it has: at most one read per this time for all
 *  the pinned rooms together, failures included. */
export const PINNED_FRESH_MS = 30_000;

export type PinnedThreadsSnapshot = {
  threads: InboxThread[];
  phase: "idle" | "loading" | "ready" | "error";
};

/** The threads behind the hover lists of the rooms pinned on the rail (PinnedRooms): your threads of every room,
 *  read once (GET /api/inbox/threads?via=pins, the whole list: one indexed D1 read, no room wakes up) and cut per
 *  room by the list. What it has stays on screen while a new read is on its way, or fails. */
export function createPinnedThreads(
  services: Pick<BrowserApplicationServices, "active" | "personal" | "actions">,
  now: () => number = Date.now,
) {
  const state = writable<PinnedThreadsSnapshot>({ threads: [], phase: "idle" });
  let at = -Infinity,
    account = -1,
    ticket = 0;
  return {
    state,
    /** A list opened (`again`: the person asked to try again; `via` "folder": the star opened the folder). */
    async read(again = false, via: "pins" | "folder" = "pins") {
      if (!services.active()) return;
      const revision = get(services.personal.state).identityRevision;
      if (revision !== account) {
        account = revision;
        at = -Infinity;
        state.set({ threads: [], phase: "idle" });
      }
      if (!again && now() - at < PINNED_FRESH_MS) return;
      at = now();
      const mine = ++ticket;
      const owns = () =>
        mine === ticket &&
        services.active() &&
        get(services.personal.state).identityRevision === revision;
      state.update((value) => ({ ...value, phase: "loading" }));
      try {
        const { threads } = await services.personal.api.inboxThreads(
          undefined,
          undefined,
          via,
        );
        if (owns()) state.set({ threads, phase: "ready" });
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
