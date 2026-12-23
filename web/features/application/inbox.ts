import { get, writable } from "svelte/store";
import type { BrowserApplicationServices } from "./browser";
import type { ApplicationRoomScope } from "./types";
import type { ApplicationRoute } from "../app-navigation/router";
import type { InboxThread } from "../../../shared/schemas";
import { HomeFailure } from "../home/api";
import { AUTH_REQUEST_TIMEOUT, type AuthClock } from "../auth/owner";
import { createAgentLease } from "../agents/lease";
import { clientClock } from "../../lib/client/clock";
import { dismissThread, threadDone } from "../state/threads";
import { threadKey } from "./threadInbox";
import { cursorAfter, decodeCursor } from "../../../shared/inboxCursor";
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
  /** The page at `next` failed: the list's foot says so, and asks again only on "Tentar de novo" (`retry`), or when a
   *  refresh finds the end of the list. */
  moreFailed?: boolean;
  /** "loading": a refresh is on its way. The list keeps the order it drew, and asks for no next page, until it ends
   *  (ThreadInbox `holding`). */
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
/** The longest page of GET /api/inbox/threads (src/forYou.ts FOR_YOU_PAGE_MAX). */
const LONG_PAGE = 50;
/** A refresh reads at most this many pages, one after the other. */
const REFRESH_PAGES = 4;
/** Back at a kept list: its rows are drawn at once, and it reads again when the slide is over. */
export const BACK_AT_LIST_MS = 500;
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
const placeOf = (row: InboxThread) => ({
  ts: row.ts,
  book: row.book_id,
  thread: row.thread,
});
/** A row is after a page's end (`cursor`; null: the list's end, so no row is). */
function rowAfter(row: InboxThread, cursor: string | null) {
  const end = decodeCursor(cursor);
  return !!end && cursorAfter(placeOf(row), end);
}
/** A refresh's `next`. A next page that failed stays failed, also when a row moved the cursor: nothing asks for it again
 *  without a click. */
const nextFrom = (value: InboxSnapshot, next: string | null) => ({
  next,
  moreFailed: !!value.moreFailed && !!next,
});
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
    | "accountCopy"
    | "rooms"
  >,
  clock?: AuthClock,
  room?: string,
) {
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
    generation = 0;
  // One read of the server at a time: a refresh (all its pages, one deadline) or a next page. Only `close` cancels it.
  //   `next` is where the last read from the top ended: a refresh sets it, and next pages go on from it. Rows after it
  //   stay as they were until a next page reads them again.
  //   A refresh asked for during a next page runs right after it; during a refresh, THREADS_AGAIN_MS after it (`due`).
  //   A next page that you click for during a refresh runs right after it, before a refresh that waits. If the refresh
  //   fails, it runs after the next good one (`wanted`: one click, however many).
  //   A page that failed stays failed until "Tentar de novo", also through a refresh.
  // The pause of a pill with no rows is the list's (pageSearch.ts): a refresh does not end it.
  let job: object | null = null,
    due = false,
    wanted = false;
  // The server answered this opening: `next` is where its pages end. A saved copy's `next` is not known.
  let answered = false;
  // Rows that a next page did not have at their place (gone, or moved up a moment ago), and rows you marked done here.
  // The next refresh takes them out, unless it reads them.
  const missed = new Set<string>();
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
  /** The read ended: what waited for it. */
  function end(mine: object, binding: InboxBinding, kind: "refresh" | "page") {
    if (job !== mine) return;
    job = null;
    if (wanted && get(state).phase === "ready") {
      wanted = false;
      void loadMore(binding);
    }
    if (job || !due) return;
    due = false;
    if (!owns(binding)) return;
    if (kind === "page") void refresh(binding);
    else refreshSoon(binding);
  }
  function close(expected?: InboxBinding) {
    if (expected && get(state).binding !== expected) return;
    generation++;
    job = null;
    due = wanted = false;
    reader.cancel();
    timers.cancel(again);
    again = undefined;
    answered = false;
    missed.clear();
    state.update((value) => ({
      ...value,
      binding: null,
      threads: [],
      next: null,
      more: false,
      moreFailed: false,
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
  function refreshSoon(binding: InboxBinding, wait = THREADS_AGAIN_MS) {
    timers.cancel(again);
    again = timers.schedule(() => {
      again = undefined;
      if (owns(binding)) void refresh(binding);
    }, wait);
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
  /** A page of the server joins the list. Each row of it is the newest one, in the place of the one that the list had. No
   *  row goes here. */
  function land(value: InboxSnapshot, page: InboxThread[]) {
    const fresh = new Map(page.map((row) => [threadKey(row), row]));
    for (const key of fresh.keys()) missed.delete(key);
    return [
      ...reuseThreads(value.threads, [...fresh.values()]),
      ...value.threads.filter((row) => !fresh.has(threadKey(row))),
    ].sort((a, b) => (cursorAfter(placeOf(a), placeOf(b)) ? 1 : -1));
  }
  /** Reads the list again from the top, in pages, down to its last row: REFRESH_PAGES at most. The rows show as each page
   *  comes. At the end, a row that these pages should have and do not have goes; a page that fails fails the refresh,
   *  and no row goes. */
  async function refresh(binding: InboxBinding) {
    if (!owns(binding)) return;
    timers.cancel(again);
    again = undefined;
    if (job) {
      due = true;
      return;
    }
    const mine = (job = {});
    const mineStill = () => owns(binding) && job === mine;
    state.update((value) => ({ ...value, phase: "loading", error: null }));
    try {
      if (!mineStill()) return;
      // One D1 read for each page (src/forYou.ts); the web does not read /api/inbox (its 30-room tasks fan-out).
      await reader.run(async (signal) => {
        const before = get(state),
          // One more for a list read to its end, so the answer says that it still ends there.
          extra = answered && !before.next ? 1 : 0,
          seen = new Set<string>();
        let left = before.threads.length,
          cursor: string | null = null;
        for (let page = 0; page < REFRESH_PAGES; page++) {
          const read = await services.personal.api.inboxThreads(signal, {
            limit: Math.min(
              LONG_PAGE,
              Math.max(page ? 1 : INBOX_PAGE, left + extra),
            ),
            ...(cursor ? { cursor } : {}),
            ...(room ? { room } : {}),
          });
          if (signal.aborted || !mineStill()) return;
          services.stateModule.setThreads(read.threads);
          const matchesScope =
            !room || read.threads.every((row) => row.book_id === room);
          const rows = room
            ? read.threads.filter((row) => row.book_id === room)
            : read.threads;
          const next = matchesScope ? (read.next ?? null) : null;
          // The first answer of this opening, or a page that is the whole list (or has no place to compare), takes the
          // place of all the rows.
          const whole: boolean = !page && (!answered || !decodeCursor(next));
          answered = true;
          for (const row of rows) seen.add(threadKey(row));
          state.update((value) => ({
            ...value,
            threads: whole
              ? reuseThreads(value.threads, rows)
              : land(value, rows),
            ...nextFrom(value, next),
            loaded: true,
            ...(page
              ? {}
              : {
                  scopeComplete:
                    !!room && matchesScope && read.scope_complete === true,
                }),
          }));
          cursor = next;
          left = get(state).threads.filter((row) => rowAfter(row, next)).length;
          if (whole || !next || !left) break;
        }
        // Something changed during the reads and a refresh is on its way: it says what goes.
        const last = cursor;
        if (!due && again === undefined) {
          const gone = (row: InboxThread) =>
            !seen.has(threadKey(row)) &&
            (missed.has(threadKey(row)) || !rowAfter(row, last));
          state.update((value) =>
            value.threads.some(gone)
              ? {
                  ...value,
                  threads: value.threads.filter((row) => !gone(row)),
                }
              : value,
          );
          missed.clear();
        }
      }, AUTH_REQUEST_TIMEOUT);
      if (!mineStill()) return;
      state.update((value) => ({ ...value, phase: "ready" }));
      if (!room)
        services.accountCopy?.inbox(binding.account, get(state).threads);
    } catch (error) {
      if (!mineStill()) return;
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
    } finally {
      end(mine, binding, "refresh");
    }
  }
  /** The next page (the list's foot came into view): its rows join the list, once each. */
  async function loadMore(binding: InboxBinding, long = false) {
    const now = get(state);
    if (job && now.phase === "loading") wanted = true;
    if (
      job ||
      !owns(binding) ||
      !now.next ||
      now.moreFailed ||
      now.phase !== "ready"
    )
      return;
    const cursor = now.next,
      mine = (job = {});
    const mineStill = () => owns(binding) && job === mine;
    state.update((value) => ({ ...value, more: true }));
    try {
      const read = await reader.run(
        (signal) =>
          services.personal.api.inboxThreads(signal, {
            // Rows that the list has after the cursor are read again: in long pages.
            limit:
              long || now.threads.some((row) => rowAfter(row, cursor))
                ? LONG_PAGE
                : INBOX_PAGE,
            cursor,
            ...(room ? { room } : {}),
          }),
        AUTH_REQUEST_TIMEOUT,
      );
      if (!mineStill()) return;
      services.stateModule.setThreads(read.threads);
      state.update((value) => {
        const matchesScope =
          !room || read.threads.every((row) => row.book_id === room);
        const next = matchesScope ? (read.next ?? null) : null;
        return {
          ...value,
          threads: matchesScope ? land(value, read.threads) : value.threads,
          next,
          more: false,
          scopeComplete: !!room && matchesScope && read.scope_complete === true,
        };
      });
      const found = new Set(read.threads.map(threadKey));
      for (const row of get(state).threads)
        if (
          !found.has(threadKey(row)) &&
          rowAfter(row, cursor) &&
          !rowAfter(row, read.next ?? null)
        )
          missed.add(threadKey(row));
      if (!room)
        services.accountCopy?.inbox(binding.account, get(state).threads);
    } catch (error) {
      if (!mineStill()) return;
      if (error instanceof HomeFailure && error.status === 401)
        services.actions.sessionLost();
      else
        state.update((value) => ({ ...value, more: false, moreFailed: true }));
    } finally {
      end(mine, binding, "page");
    }
  }
  /** "Tentar de novo": what failed last. After a refresh that failed, it is only the refresh: a page that failed before
   *  it still waits for its own click. */
  function retry(binding: InboxBinding) {
    if (!owns(binding)) return;
    if (get(state).phase === "error") return void refresh(binding);
    state.update((value) => ({ ...value, moreFailed: false }));
    void loadMore(binding);
  }
  /** The Home's open thread changed something in a room: /api/me and the list read again. */
  function changed(binding: InboxBinding) {
    if (!owns(binding)) return;
    services.personal.invalidate();
    refreshSoon(binding);
  }
  return {
    state,
    owns,
    refresh,
    refreshSoon,
    loadMore,
    retry,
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
      // After a reload, the global Inbox draws its saved first page at once (state/accountCache.ts), and keeps its
      // order while its first page is on its way (`phase` "loading": ThreadInbox `holding`).
      const saved = room
        ? null
        : (services.accountCopy?.takeInbox(person.email) ?? null);
      state.update((value) => ({
        ...value,
        binding,
        threads: saved ?? [],
        next: null,
        more: false,
        phase: saved ? "loading" : "idle",
        error: null,
        loaded: !!saved,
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
    /** The open thread was marked done (`${book_id}/${thread}`, `threadDone` sent it): its row leaves every list now
     *  (the state module's `done`), then the list reads again. */
    markDone(binding: InboxBinding, key: string) {
      if (!owns(binding)) return;
      const cut = key.indexOf("/");
      threadDone(services.stateModule, key.slice(0, cut), key.slice(cut + 1));
      // The pages never say that it is done, and the intent ends (CONFIRM_MS): past the refresh's pages, it would show
      // again.
      missed.add(key);
      changed(binding);
    },
    /** "Marcar como lida" / "Marcar como não lida" on a row: every list and number at once (rooms `threadRead`). */
    markRead(
      binding: InboxBinding,
      row: Pick<InboxThread, "book_id" | "thread">,
      read: boolean,
    ) {
      if (!owns(binding)) return;
      void services.rooms.threadRead(row.book_id, row.thread, !read);
      changed(binding);
    },
    /** "Dispensar notificações": out of every list at once (the state module's `dismiss`), the server keeps it. */
    async dismiss(
      binding: InboxBinding,
      row: Pick<InboxThread, "book_id" | "thread" | "ts">,
      seenId: number,
      say: (text: string) => void,
      t: (text: string) => string,
    ) {
      if (!owns(binding)) return;
      const result = await dismissThread(
        services.stateModule,
        (command) => services.actions.dismissThread(row.book_id, command),
        row,
        seenId,
        (text) => {
          if (owns(binding)) say(text);
        },
        t,
      );
      if (result && (result.ok || result.error === "thread changed"))
        changed(binding);
    },
    changed,
    dispose() {
      if (!active) return;
      active = false;
      job = null;
      due = wanted = false;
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

/** The foot of a list of this owner's pages (ThreadInbox): the next page, or what failed and its "Tentar de novo". */
export function inboxFoot(
  owner: ApplicationInbox | undefined,
  view: InboxSnapshot | undefined,
) {
  const binding = view?.binding;
  const run = (act: (owner: ApplicationInbox, binding: InboxBinding) => void) =>
    owner && binding && owner.owns(binding) && act(owner, binding);
  return {
    more: !!view?.next,
    paging: !!view?.more,
    failed: !!view && (view.phase === "error" || !!view.moreFailed),
    onmore: (long?: boolean) =>
      void run((owner, binding) => void owner.loadMore(binding, long)),
    onretry: () => void run((owner, binding) => owner.retry(binding)),
  };
}
