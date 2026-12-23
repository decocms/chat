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
/** A row is after a page's end (`cursor`; null: the list's end, so no row is). With a cursor that says no place, each
 *  row can be. */
function rowAfter(row: InboxThread, cursor: string | null) {
  const end = decodeCursor(cursor);
  return end ? cursorAfter(placeOf(row), end) : !!cursor;
}
/** The end that is further down the list (null: the list's end). */
function furtherEnd(a: string | null, b: string | null) {
  const x = decodeCursor(a),
    y = decodeCursor(b);
  return x && y ? (cursorAfter(x, y) ? a : b) : null;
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
  // One read of the server at a time: a refresh (all its pages) or a next page. Only `close` cancels it.
  //   A refresh asked for during a next page runs right after it; during a refresh, THREADS_AGAIN_MS after it (`due`).
  //   A next page is not asked for during a read (`loadMore` does nothing): the list's foot looks again when it ends.
  //   A page that failed stays failed until "Tentar de novo", also through a refresh.
  // The pause of a pill with no rows is the list's (pageSearch.ts): a refresh does not end it.
  let job: object | null = null,
    due = false;
  // The server answered this opening: `next` is where its pages end. A saved copy's `next` is not known.
  let answered = false;
  // A list longer than REFRESH_PAGES: where the turn of its far rows goes on (`readReached`; null: from their start).
  let turnFrom: string | null = null;
  // Rows that a read did not have at their place, and the round of the far rows it was in. Such a row is gone, or it
  // moved to a page not read yet. It stays as it was until a read has it, or until all the pages reached were read
  // without it (`dropMissed`): no state of the list is without a row that is still yours.
  const missed = new Map<string, number>();
  let round = 0;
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
  /** The read ended: the refresh that waited for it. */
  function end(mine: object, binding: InboxBinding, kind: "refresh" | "page") {
    if (job !== mine) return;
    job = null;
    if (!due) return;
    due = false;
    if (!owns(binding)) return;
    if (kind === "page") void refresh(binding);
    else refreshSoon(binding);
  }
  function close(expected?: InboxBinding) {
    if (expected && get(state).binding !== expected) return;
    generation++;
    job = null;
    due = false;
    reader.cancel();
    timers.cancel(again);
    again = undefined;
    answered = false;
    turnFrom = null;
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
  /** A read of the server joins the list. Each row of it is the newest one, in the place of the one that the list had.
   *  No row goes here: one that should be on this page (`from`: its cursor, `to`: the next one) and is not is `missed`. */
  function land(
    value: InboxSnapshot,
    page: InboxThread[],
    from: string | null,
    to: string | null,
  ) {
    const fresh = new Map(page.map((row) => [threadKey(row), row]));
    for (const key of fresh.keys()) missed.delete(key);
    const rest = value.threads.filter((row) => !fresh.has(threadKey(row)));
    for (const row of rest)
      if (
        (!from || rowAfter(row, from)) &&
        !rowAfter(row, to) &&
        !missed.has(threadKey(row))
      )
        missed.set(threadKey(row), round);
    return [...reuseThreads(value.threads, [...fresh.values()]), ...rest].sort(
      (a, b) => (cursorAfter(placeOf(a), placeOf(b)) ? 1 : -1),
    );
  }
  /** All the pages reached were read: the rows missed before `until` are gone. */
  function dropMissed(until = Infinity) {
    // Something changed during the reads and a refresh is on its way: it says.
    if (due || again !== undefined) return;
    const gone = new Set(
      [...missed].filter(([, since]) => since < until).map(([key]) => key),
    );
    if (!gone.size) return;
    for (const key of gone) missed.delete(key);
    state.update((value) => ({
      ...value,
      threads: value.threads.filter((row) => !gone.has(threadKey(row))),
    }));
  }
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
      // One D1 read (src/forYou.ts); the web does not read /api/inbox (its 30-room tasks fan-out). The first page, as
      // long as what the list already shows, up to the server's longest page. The rows after it, down to where the list
      // was read, stay: a row you can see never goes because the page is short.
      const before = get(state),
        reach = answered ? before.next : null,
        shown = before.threads.length;
      const read = await reader.run(
        (signal) =>
          services.personal.api.inboxThreads(signal, {
            // One more for a list read to its end, so the answer says that it still ends there.
            limit: Math.min(
              LONG_PAGE,
              Math.max(INBOX_PAGE, shown + (reach ? 0 : 1)),
            ),
            ...(room ? { room } : {}),
          }),
        AUTH_REQUEST_TIMEOUT,
      );
      if (!mineStill()) return;
      services.stateModule.setThreads(read.threads);
      const matchesScope =
        !room || read.threads.every((row) => row.book_id === room);
      const pageEnd = matchesScope ? (read.next ?? null) : null,
        page = room
          ? read.threads.filter((row) => row.book_id === room)
          : read.threads;
      // The first answer of this opening, or a page that is the whole list (or has no
      // place to compare), takes the place of all the rows.
      const whole = !answered || !decodeCursor(pageEnd);
      answered = true;
      if (whole) missed.clear();
      state.update((value) => ({
        ...value,
        threads: whole
          ? reuseThreads(value.threads, page)
          : land(value, page, null, pageEnd),
        ...(whole ? nextFrom(value, pageEnd) : {}),
        error: null,
        loaded: true,
        scopeComplete: !!room && matchesScope && read.scope_complete === true,
      }));
      if (!room)
        services.accountCopy?.inbox(binding.account, get(state).threads);
      const next =
        pageEnd && !whole
          ? await readReached(mineStill, before, page, pageEnd)
          : pageEnd;
      if (!mineStill()) return;
      state.update((value) => ({
        ...value,
        ...nextFrom(value, next),
        phase: "ready",
      }));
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
  /** After a refresh's first page (`page`, down to `end`), the other pages that the list reached, one after the other.
   *  Returns the next page's cursor: where the pages read from the top end, so no new thread is between them and the next
   *  page. When all that the list had was read, the threads that are no longer for you go (done, deleted, dismissed on
   *  another device). The last read of a list that is longer takes one page of the rest in turn, and a thread goes after a
   *  full round without it. A page that fails fails the refresh: its rows stay, none goes. */
  async function readReached(
    mineStill: () => boolean,
    before: InboxSnapshot,
    page: readonly InboxThread[],
    end: string,
  ): Promise<string | null> {
    const reach = before.next;
    const passed = (place: string | null) =>
      !place || (!!reach && furtherEnd(place, reach) === place);
    const read = async (cursor: string, limit: number) => {
      const answer = await reader.run(
        (signal) =>
          services.personal.api.inboxThreads(signal, {
            limit,
            cursor,
            ...(room ? { room } : {}),
          }),
        AUTH_REQUEST_TIMEOUT,
      );
      if (!mineStill()) return null;
      if (room && answer.threads.some((row) => row.book_id !== room))
        throw Error("Another room's threads");
      services.stateModule.setThreads(answer.threads);
      const to = answer.next ?? null;
      state.update((value) => ({
        ...value,
        threads: land(value, answer.threads, cursor, to),
      }));
      return { rows: answer.threads, to };
    };
    const after = (cursor: string | null) =>
      get(state).threads.filter((row) => rowAfter(row, cursor));
    let place: string | null = end,
      last = page;
    for (let left = REFRESH_PAGES - 2; left > 0 && place; left--) {
      const rest: InboxThread[] = after(place);
      if (passed(place) || (!rest.length && !missed.size)) break;
      // As many as there are left, so the list does not grow; one more to pass its end when a row is missed. A list read
      // to its end asks for a long page, to see that end.
      const answer = await read(
        place,
        reach
          ? Math.min(
              LONG_PAGE,
              (rest.length || INBOX_PAGE) + (missed.size ? 1 : 0),
            )
          : LONG_PAGE,
      );
      if (!answer) return null;
      last = answer.rows;
      place = answer.to;
    }
    /** All that the list had was read, from the top. */
    const done = (place: string | null) =>
      !after(place).length && (passed(place) || !missed.size);
    if (!done(place)) {
      // The last read: the rest, or one page of it in turn. It skips nothing, so a round is a proof.
      const from = place!;
      const turn =
        turnFrom &&
        after(turnFrom).length &&
        furtherEnd(turnFrom, from) !== from
          ? turnFrom
          : from;
      const answer = await read(turn, LONG_PAGE);
      if (!answer) return null;
      turnFrom = answer.to;
      if (turn === from) {
        last = answer.rows;
        place = answer.to;
      }
      if (!done(place)) {
        const roundEnds = !after(answer.to).length;
        if (roundEnds) {
          // What a whole round did not find is gone.
          turnFrom = null;
          dropMissed(round++);
        }
        // A row that did not move since the last refresh: what was read after it then is still there, with nothing new
        // between (new activity goes on top). So the next page is the one after the end reached before.
        const old = new Map(
          before.threads.map((row) => [threadKey(row), row.ts]),
        );
        const joined = last.some(
          (row) => old.get(threadKey(row)) === row.ts && !rowAfter(row, reach),
        );
        if (!joined || passed(place)) return place;
        return !reach && roundEnds ? answer.to : reach;
      }
    }
    turnFrom = null;
    dropMissed();
    return place;
  }
  /** The next page (the list's foot came into view): its rows join the list, once each. */
  async function loadMore(binding: InboxBinding, long = false) {
    const now = get(state);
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
            limit: long ? LONG_PAGE : INBOX_PAGE,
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
          threads: matchesScope
            ? land(value, read.threads, cursor, next)
            : value.threads,
          next,
          more: false,
          scopeComplete: !!room && matchesScope && read.scope_complete === true,
        };
      });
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
  /** "Tentar de novo": the page that failed. During a refresh, the list's foot asks for it when the refresh ends. */
  function retry(binding: InboxBinding) {
    if (!owns(binding)) return;
    state.update((value) => ({ ...value, moreFailed: false }));
    if (get(state).phase === "error") void refresh(binding);
    else void loadMore(binding);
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
      due = false;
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
