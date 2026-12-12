import { get, writable } from "svelte/store";
import type { InboxThread } from "../../../shared/schemas";
import { HomeFailure } from "../home/api";
import type { BrowserApplicationServices } from "./browser";
import type { ApplicationInbox } from "./inbox";

/** One page for the rail's hover list: more than it shows at once, and no second page ("Abrir Inbox" has the rest). */
export const HOVER_THREADS = 30;
/** Opening the list again within this time shows what it has: at most one read per this time, failures included. */
export const HOVER_FRESH_MS = 30_000;

export type ThreadsHoverSnapshot = {
  threads: InboxThread[];
  phase: "idle" | "loading" | "ready" | "error";
};

/** The threads behind the rail cube's hover list (ThreadsHover). On the Inbox's pages it reads nothing: the Inbox's
 *  own list is open there and the hover shows that one. In a room the Inbox is closed, so it reads the same route,
 *  throttled; what it has stays on screen while a new read is on its way, or fails. */
export function createThreadsHover(
  services: Pick<BrowserApplicationServices, "active" | "personal" | "actions">,
  inbox: Pick<ApplicationInbox, "state">,
  now: () => number = Date.now,
) {
  const state = writable<ThreadsHoverSnapshot>({ threads: [], phase: "idle" });
  let at = -Infinity,
    account = -1,
    ticket = 0;
  return {
    state,
    /** The list opened (`again`: the person asked to try again). */
    async read(again = false) {
      if (!services.active()) return;
      const revision = get(services.personal.state).identityRevision;
      if (revision !== account) {
        account = revision;
        at = -Infinity;
        state.set({ threads: [], phase: "idle" });
      }
      if (get(inbox.state).binding) return;
      if (!again && now() - at < HOVER_FRESH_MS) return;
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
          { limit: HOVER_THREADS },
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
export type ThreadsHover = ReturnType<typeof createThreadsHover>;
