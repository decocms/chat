import { get, writable } from "svelte/store";
import type { BrowserApplicationServices } from "./browser";
import type { ApplicationRoomScope } from "./types";
import type { ApplicationRoute } from "../app-navigation/router";
import type { InboxThread } from "../../../shared/schemas";
import { HomeFailure } from "../home/api";
import { AUTH_REQUEST_TIMEOUT, type AuthClock } from "../auth/owner";
import { createAgentLease } from "../agents/lease";
import { clientClock } from "../../lib/client/clock";
import { dismissThreadNotification } from "../room-sidebar/threadActions";
export type InboxBinding = {
  account: string;
  revision: number;
  generation: number;
  roomId: string | null;
  navigationRevision: number;
  roomScope?: ApplicationRoomScope;
  trigger?: HTMLElement;
  /** The Home's list (`open({ page })`): it stays open while you move between its pages (the Home and the rooms it
   *  opened, `page(route)`), so opening an item does not read the list again. */
  page?: (route: ApplicationRoute) => boolean;
};
export type InboxSnapshot = {
  binding: InboxBinding | null;
  /** The Inbox's threads (GET /api/inbox/threads, src/forYou.ts): every thread that is for you, across your rooms. */
  threads: InboxThread[];
  /** The next page's cursor (null: the list is whole). */
  next: string | null;
  /** A next page is on its way. */
  more: boolean;
  phase: "idle" | "loading" | "ready" | "error";
  error: string | null;
};
/** The Inbox reads about this many threads at a time, and the next ones as you scroll (Gimenes: "load about 10
 *  and do infinite scroll"). */
export const INBOX_PAGE = 10;
/** After /api/me's waits change, the Inbox's threads read again once this quiet time passed (a burst = one read). */
export const THREADS_AGAIN_MS = 2000;
/** The same thread keeps its object when nothing in it changed (the list keeps its rows). */
function reuseThreads(previous: readonly InboxThread[], next: InboxThread[]) {
  const before = new Map(
    previous.map((row) => [`${row.book_id}/${row.thread}`, row]),
  );
  return next.map((row) => {
    const old = before.get(`${row.book_id}/${row.thread}`);
    return old && JSON.stringify(old) === JSON.stringify(row) ? old : row;
  });
}
/** The global Inbox (Gimenes, mock inbox-ux): the threads that are for you, read for one account and opening. It
 *  owns no waits (the red numbers are /api/me's) and has no action of its own: opening a thread reads it in its room
 *  (the room beside the list, or the room). Every callback belongs to one account/opening. */
export function createApplicationInbox(
  services: Pick<
    BrowserApplicationServices,
    | "active"
    | "state"
    | "personal"
    | "actions"
    | "rootRoom"
    | "roomScope"
    | "ownsRoom"
  >,
  clock?: AuthClock,
) {
  // Threads marked done from the open thread (`markDone`): out of the list at once, before the server's next read
  // has them done too (for_you done = 1), so a read that lands before the room wrote it does not bring them back.
  // The sidebar's list (InboxNav) and the page beside it (HomeDesk) read the same set. A new binding clears it.
  const done = writable<ReadonlySet<string>>(new Set());
  const state = writable<InboxSnapshot>({
    binding: null,
    threads: [],
    next: null,
    more: false,
    phase: "idle",
    error: null,
  });
  const timers = clock ?? clientClock;
  let again: unknown;
  let active = true,
    generation = 0,
    readRevision = 0;
  const reader = createAgentLease(
    clock ? { ...clock, now: () => Date.now() } : undefined,
  );
  const sameScope = (binding: InboxBinding) => {
    const account = get(services.personal.state);
    const route = get(services.state);
    return (
      active &&
      services.active() &&
      (binding.page
        ? binding.page(route.route)
        : (!binding.roomScope || services.ownsRoom(binding.roomScope)) &&
          route.navigationGeneration === binding.navigationRevision &&
          (route.route.kind === "room" ? route.route.target.roomId : null) ===
            binding.roomId) &&
      account.identityRevision === binding.revision &&
      account.me?.email === binding.account
    );
  };
  const owns = (binding: InboxBinding) =>
    get(state).binding === binding && sameScope(binding);
  function close(expected?: InboxBinding) {
    if (expected && get(state).binding !== expected) return;
    generation++;
    readRevision++;
    reader.cancel();
    timers.cancel(again);
    again = undefined;
    state.update((value) => ({
      ...value,
      binding: null,
      threads: [],
      next: null,
      more: false,
      phase: "idle",
      error: null,
    }));
  }
  let lastWaits = services.personal.peek()?.waits;
  const stopPersonal = services.personal.state.subscribe((value) => {
    const nextWaits = value.me?.waits;
    const changed = nextWaits !== lastWaits;
    lastWaits = nextWaits;
    const binding = get(state).binding;
    if (
      binding &&
      (value.identityRevision !== binding.revision ||
        value.me?.email !== binding.account)
    )
      close(binding);
    else if (binding && changed && owns(binding)) {
      // What waits on you changed (a new thread may be for you now): the list reads again, once per burst.
      timers.cancel(again);
      again = timers.schedule(() => {
        again = undefined;
        if (owns(binding)) void refresh(binding);
      }, THREADS_AGAIN_MS);
    }
  });
  let navigation = get(services.state).navigationGeneration;
  const stopRoute = services.state.subscribe((value) => {
    const page = get(state).binding?.page;
    if (
      (navigation !== value.navigationGeneration && !page?.(value.route)) ||
      value.sessionDenied ||
      value.lifecycle === "disposed"
    )
      close();
    navigation = value.navigationGeneration;
  });
  const stopRoom = services.rootRoom.state.subscribe(() => {
    const binding = get(state).binding;
    if (binding?.roomScope && !services.ownsRoom(binding.roomScope))
      close(binding);
  });
  async function refresh(binding: InboxBinding) {
    if (!owns(binding)) return;
    const ticket = ++readRevision;
    state.update((value) => ({ ...value, phase: "loading", error: null }));
    if (!owns(binding) || ticket !== readRevision) return;
    try {
      // One D1 read (src/forYou.ts); the web does not read /api/inbox (its 30-room tasks fan-out). The first page, as
      // long as what the list already shows (a read after a change keeps the pages you scrolled to).
      const shown = get(state).threads.length;
      const read = await reader.run(
        (signal) =>
          services.personal.api.inboxThreads(signal, {
            limit: Math.min(50, Math.max(INBOX_PAGE, shown)),
          }),
        AUTH_REQUEST_TIMEOUT,
      );
      if (owns(binding) && ticket === readRevision)
        state.update((value) => ({
          ...value,
          threads: reuseThreads(value.threads, read.threads),
          next: read.next ?? null,
          phase: "ready",
          error: null,
        }));
    } catch (error) {
      if (!owns(binding) || ticket !== readRevision) return;
      if (error instanceof HomeFailure && error.status === 401)
        services.actions.sessionLost();
      else
        state.update((value) => ({
          ...value,
          phase: "error",
          error:
            error instanceof Error && error.message === "timeout"
              ? "timeout"
              : "read",
        }));
    }
  }
  /** The next page (the list's foot came into view): its rows join the list, once each. */
  async function loadMore(binding: InboxBinding) {
    const now = get(state);
    if (!owns(binding) || !now.next || now.more || now.phase !== "ready")
      return;
    const cursor = now.next,
      ticket = readRevision;
    state.update((value) => ({ ...value, more: true }));
    try {
      const read = await services.personal.api.inboxThreads(undefined, {
        limit: INBOX_PAGE,
        cursor,
      });
      if (!owns(binding) || ticket !== readRevision) return;
      state.update((value) => {
        const known = new Set(
          value.threads.map((row) => `${row.book_id}/${row.thread}`),
        );
        return {
          ...value,
          threads: [
            ...value.threads,
            ...read.threads.filter(
              (row) => !known.has(`${row.book_id}/${row.thread}`),
            ),
          ],
          next: read.next ?? null,
          more: false,
        };
      });
    } catch (error) {
      if (error instanceof HomeFailure && error.status === 401)
        services.actions.sessionLost();
      if (owns(binding) && ticket === readRevision)
        state.update((value) => ({ ...value, more: false }));
    }
  }
  /** The Home's open thread changed something in a room: /api/me and the list read again. */
  function changed(binding: InboxBinding) {
    if (!owns(binding)) return;
    services.personal.invalidate();
    void services.personal.refresh();
    void refresh(binding);
  }
  return {
    state,
    done,
    owns,
    refresh,
    loadMore,
    open(trigger?: HTMLElement, page?: (route: ApplicationRoute) => boolean) {
      if (!active || !services.active()) return;
      const data = get(services.personal.state);
      const person = data.me;
      if (!person) return;
      const before = get(services.state);
      const context: InboxBinding = {
        account: person.email,
        revision: data.identityRevision,
        generation: 0,
        roomId:
          before.route.kind === "room" ? before.route.target.roomId : null,
        navigationRevision: before.navigationGeneration,
        trigger,
        // A page binding follows its pages, never one room's scope.
        roomScope:
          before.route.kind === "room" && !page
            ? (services.roomScope() ?? undefined)
            : undefined,
        ...(page ? { page } : {}),
      };
      const departure = generation + 1;
      close();
      if (generation !== departure || get(state).binding || !sameScope(context))
        return;
      const binding: InboxBinding = {
        ...context,
        generation: ++generation,
      };
      done.set(new Set());
      state.update((value) => ({
        ...value,
        binding,
        threads: [],
        next: null,
        more: false,
        phase: "idle",
        error: null,
      }));
      if (owns(binding)) void refresh(binding);
    },
    close,
    restoreFocus(binding: InboxBinding) {
      const trigger = binding.trigger;
      if (
        generation === binding.generation + 1 &&
        !get(state).binding &&
        sameScope(binding) &&
        trigger?.isConnected &&
        trigger.getClientRects().length
      )
        trigger.focus();
    },
    /** The open thread was marked done (`${book_id}/${thread}`): its row leaves the list now, then the list reads
     *  again. */
    markDone(binding: InboxBinding, key: string) {
      if (!owns(binding)) return;
      done.set(new Set([...get(done), key]));
      changed(binding);
    },
    async dismiss(
      binding: InboxBinding,
      row: InboxThread,
      say: (text: string) => void,
      t: (text: string) => string,
    ) {
      if (!owns(binding)) return;
      const ok = await dismissThreadNotification(
        (command) => services.actions.dismissThread(row.book_id, command),
        row.thread,
        row.last?.id ?? 0,
        (text) => {
          if (owns(binding)) say(text);
        },
        t,
      );
      if (!ok || !owns(binding)) return;
      services.personal.threadDismissed(row.book_id, row.thread);
      state.update((value) => ({
        ...value,
        threads: value.threads.filter(
          (thread) =>
            thread.book_id !== row.book_id || thread.thread !== row.thread,
        ),
      }));
      changed(binding);
    },
    changed,
    dispose() {
      if (!active) return;
      active = false;
      readRevision++;
      stopPersonal();
      stopRoute();
      stopRoom();
      reader.cancel();
      timers.cancel(again);
      state.update((value) => ({
        ...value,
        binding: null,
        threads: [],
        next: null,
        more: false,
        phase: "idle",
        error: null,
      }));
    },
  };
}
export type ApplicationInbox = ReturnType<typeof createApplicationInbox>;
