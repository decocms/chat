import { get, writable } from "svelte/store";
import type { BrowserApplicationServices } from "./browser";
import type { ApplicationRoomScope } from "./types";
import type { ApplicationRoute } from "../app-navigation/router";
import type { InboxThread } from "../../../shared/schemas";
import { HomeFailure } from "../home/api";
import { AUTH_REQUEST_TIMEOUT, type AuthClock } from "../auth/owner";
import { createAgentLease } from "../agents/lease";
import { clientClock } from "../../lib/client/clock";
import type { ThreadDismissal } from "../home/personal";
import { threadKey } from "./threadInbox";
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
  /** The Inbox's threads (GET /api/inbox/threads, src/forYou.ts) as its pages listed them: which threads the list has,
   *  in the pages' order. Every page also goes to the state module's one thread map (`setThreads`), and every list
   *  draws a thread from there (threadInbox.ts `inboxThreadRows`). */
  threads: InboxThread[];
  /** The next page's cursor (null: the list is whole). */
  next: string | null;
  /** A next page is on its way. */
  more: boolean;
  /** "loading": a page is on its way. The list keeps the order it drew until it comes (ThreadInbox `holding`). */
  phase: "idle" | "loading" | "ready" | "error";
  /** This binding's first page came. Before it the list draws no row (ThreadInbox `loading`): /api/me's waits alone
   *  are not the list, and a row drawn from them would move when the page comes. */
  loaded: boolean;
  error: string | null;
  /** The server has reconciled the room projection. Its page cursor is independent. */
  scopeComplete: boolean;
};
/** The Inbox reads about this many threads at a time, and the next ones as you scroll (Gimenes: "load about 10
 *  and do infinite scroll"). */
export const INBOX_PAGE = 10;
/** After a room wrote a thread for you (`followingProjected`) or a change from the Home's open thread, the Inbox's
 *  threads read again once this quiet time passed (a burst = one read). A change of /api/me's waits reads at once. */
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
    | "stateModule"
    | "personal"
    | "actions"
    | "rootRoom"
    | "roomScope"
    | "ownsRoom"
  >,
  clock?: AuthClock,
  room?: string,
) {
  // Threads marked done from the open thread (`markDone`): out of every list at once (the state module draws them
  // done), before the server's next read has them done too (for_you done = 1), so a read that lands before the room
  // wrote it does not bring them back. A new binding of the global Inbox clears it.
  const done = services.personal.threadsDone;
  const dismissals = services.personal.threadDismissals;
  const state = writable<InboxSnapshot>({
    binding: null,
    threads: [],
    next: null,
    more: false,
    phase: "idle",
    error: null,
    loaded: false,
    scopeComplete: false,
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
      loaded: false,
      scopeComplete: false,
    }));
  }
  const signature = (
    waits: NonNullable<ReturnType<typeof services.personal.peek>>["waits"],
  ) =>
    JSON.stringify(
      waits
        .filter((wait) => !room || wait.book_id === room)
        .map((wait) => [
          wait.book_id,
          wait.thread,
          wait.ref,
          wait.ts,
          wait.thread_dismissed,
        ]),
    );
  function refreshSoon(binding: InboxBinding) {
    timers.cancel(again);
    again = timers.schedule(() => {
      again = undefined;
      if (owns(binding)) void refresh(binding);
    }, THREADS_AGAIN_MS);
  }
  const stopPersonal = services.personal.state.subscribe((value) => {
    const binding = get(state).binding;
    if (
      binding &&
      (value.identityRevision !== binding.revision ||
        value.me?.email !== binding.account)
    )
      close(binding);
  });
  // The server's /api/me (before the intents draw over it: a read you did here moves its row at once). When what
  // waits on you changed (a new thread may be for you now, or a thread has new activity), the list reads its page at
  // once and keeps its order until the page comes (`phase`, ThreadInbox `holding`). Else the waits move a row by the
  // page's old `ts`, and the page moves it again with the new one (Gimenes, df22340d msgs 3992-4043).
  let waitsRef = get(services.personal.server)?.waits;
  let lastWaits = signature(waitsRef ?? []);
  const stopServer = services.personal.server.subscribe((me) => {
    const waits = me?.waits;
    const nextWaits = waits === waitsRef ? lastWaits : signature(waits ?? []);
    waitsRef = waits;
    const changed = nextWaits !== lastWaits;
    lastWaits = nextWaits;
    const binding = get(state).binding;
    if (binding && changed && owns(binding)) void refresh(binding);
  });
  const stopFollowing = services.personal.followingProjected.subscribe(
    (notice) => {
      const binding = get(state).binding;
      if (notice && (!room || notice.book === room) && binding && owns(binding))
        refreshSoon(binding);
    },
  );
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
    timers.cancel(again);
    again = undefined;
    const ticket = ++readRevision;
    state.update((value) => ({
      ...value,
      phase: "loading",
      error: null,
      more: false,
    }));
    if (!owns(binding) || ticket !== readRevision) return;
    try {
      // One D1 read (src/forYou.ts); the web does not read /api/inbox (its 30-room tasks fan-out). The first page, as
      // long as what the list already shows (a read after a change keeps the pages you scrolled to).
      const shown = get(state).threads.length;
      const read = await reader.run(
        (signal) =>
          services.personal.api.inboxThreads(signal, {
            limit: Math.min(50, Math.max(INBOX_PAGE, shown)),
            ...(room ? { room } : {}),
          }),
        AUTH_REQUEST_TIMEOUT,
      );
      if (!owns(binding) || ticket !== readRevision) return;
      services.stateModule.setThreads(read.threads);
      const matchesScope =
        !room || read.threads.every((row) => row.book_id === room);
      state.update((value) => ({
        ...value,
        threads: reuseThreads(
          value.threads,
          room
            ? read.threads.filter((row) => row.book_id === room)
            : read.threads,
        ),
        next: matchesScope ? (read.next ?? null) : null,
        phase: "ready",
        error: null,
        loaded: true,
        scopeComplete: !!room && matchesScope && read.scope_complete === true,
      }));
      confirmFollowing(read.threads);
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
      const read = await reader.run(
        (signal) =>
          services.personal.api.inboxThreads(signal, {
            limit: INBOX_PAGE,
            cursor,
            ...(room ? { room } : {}),
          }),
        AUTH_REQUEST_TIMEOUT,
      );
      if (!owns(binding) || ticket !== readRevision) return;
      services.stateModule.setThreads(read.threads);
      state.update((value) => {
        const rows = new Map(value.threads.map((row) => [threadKey(row), row]));
        const matchesScope =
          !room || read.threads.every((row) => row.book_id === room);
        for (const row of read.threads) {
          const key = threadKey(row);
          // Waits injected into page one may also appear in their chronological page.
          if (!rows.has(key) && (!room || row.book_id === room))
            rows.set(key, row);
        }
        return {
          ...value,
          threads: [...rows.values()],
          next: matchesScope ? (read.next ?? null) : null,
          more: false,
          scopeComplete: !!room && matchesScope && read.scope_complete === true,
        };
      });
      confirmFollowing(read.threads);
    } catch (error) {
      if (!owns(binding) || ticket !== readRevision) return;
      if (error instanceof HomeFailure && error.status === 401)
        services.actions.sessionLost();
      else state.update((value) => ({ ...value, more: false }));
    }
  }
  function confirmFollowing(rows: readonly InboxThread[]) {
    const current = get(dismissals);
    let next: Map<string, ThreadDismissal> | undefined;
    for (const row of rows) {
      const key = threadKey(row),
        action = current.get(key);
      if (
        action?.confirmed &&
        action.revision !== undefined &&
        (row.follow_revision ?? 0) > action.revision
      ) {
        next ??= new Map(current);
        next.delete(key);
      }
    }
    if (next) dismissals.set(next);
  }
  /** The Home's open thread changed something in a room: /api/me and the list read again. */
  function changed(binding: InboxBinding) {
    if (!owns(binding)) return;
    services.personal.invalidate();
    refreshSoon(binding);
  }
  return {
    state,
    done,
    dismissals,
    owns,
    refresh,
    refreshSoon,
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
      if (!room) done.set(new Set());
      state.update((value) => ({
        ...value,
        binding,
        threads: [],
        next: null,
        more: false,
        phase: "idle",
        error: null,
        loaded: false,
        scopeComplete: false,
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
      row: Pick<InboxThread, "book_id" | "thread" | "ts">,
      seenId: number,
      say: (text: string) => void,
      t: (text: string) => string,
    ) {
      if (!owns(binding)) return;
      const key = threadKey(row);
      if (get(dismissals).has(key)) return;
      const pending: ThreadDismissal = { confirmed: false, seenId, at: row.ts };
      const sameAccount = () =>
        services.active() &&
        get(services.personal.state).identityRevision === binding.revision &&
        services.personal.peek()?.email === binding.account;
      dismissals.set(new Map(get(dismissals)).set(key, pending));
      try {
        const result = await dismissThreadNotification(
          (command) => services.actions.dismissThread(row.book_id, command),
          row.thread,
          seenId,
          (text) => {
            if (owns(binding)) say(text);
          },
          t,
        );
        if (!sameAccount() || get(dismissals).get(key) !== pending) return;
        if (result.ok)
          dismissals.set(
            new Map(get(dismissals)).set(key, {
              confirmed: true,
              revision: result.dismiss_revision,
            }),
          );
        if (result.ok && owns(binding)) confirmFollowing(get(state).threads);
        if (result.ok || result.error === "thread changed") changed(binding);
      } catch {
        if (owns(binding))
          say(t("Não deu pra dispensar as notificações. Tente de novo."));
      } finally {
        if (sameAccount() && get(dismissals).get(key) === pending) {
          const rest = new Map(get(dismissals));
          rest.delete(key);
          dismissals.set(rest);
        }
      }
    },
    changed,
    dispose() {
      if (!active) return;
      active = false;
      readRevision++;
      stopPersonal();
      stopServer();
      stopFollowing();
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
        loaded: false,
        scopeComplete: false,
      }));
    },
  };
}
export type ApplicationInbox = ReturnType<typeof createApplicationInbox>;
