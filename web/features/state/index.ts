// The state module: the one place that keeps the server's copies (the account's /api/me, the Inbox's threads, the open
// room, presence) and the intents drawn over them. Every view reads its facts here (shared/state/select.ts) and
// sends its changes here (intents.ts). Every red number reads `badge` (`drawn`); the reads (`read`, `readRoom`) go
// through it. The views that did not move yet read the old shapes (the personal session's `me` and `seen`), which
// draw what the intents changed (`changes`).
import { derived, get, writable, type Readable } from "svelte/store";
import { clientClock, type ClientClock } from "../../lib/client/clock";
import { attempt, CONFIRM_MS, createOverlay, type Child } from "../optimistic";
import {
  blank,
  conversationKey,
  facts,
  type NeedsYouCounts,
} from "../../../shared/state/facts";
import type { OptimisticWaits } from "../waits/optimistic";
import {
  badge,
  online,
  readPoint,
  roomRows,
  threadRows,
} from "../../../shared/state/select";
import type {
  Conversation,
  Facts,
  Intent,
  MeBook,
  Scope,
  Server,
} from "../../../shared/state/types";
import type { Room } from "../../../shared/room";
import type { InboxThread, MeResult } from "../../../shared/schemas";
import type { ThreadDismissal } from "./account";

export type { Facts, Intent, Scope, Server };

const EMPTY: Server = {
  account: null,
  me: null,
  threads: new Map(),
  room: null,
  online: {},
};

/** The server's facts with the intents over them, oldest first. Of two intents with one key, only the newer draws. */
export function draw(server: Server, intents: readonly Intent[]): Facts {
  const newest = new Map<string, Intent>();
  for (const intent of intents) {
    newest.delete(intent.key);
    newest.set(intent.key, intent);
  }
  let out = facts(server);
  for (const intent of newest.values()) out = intent.apply(out);
  return out;
}

/** The waits overlay (waits/optimistic.ts: what a reply, a reaction or an answer resolved, and what an alert said is
 *  unread for you a moment ago) drawn over the facts, until its writers send intents (the `resolve` and `arrived`
 *  intents). Same object when it draws nothing. */
export function withWaits(
  drawn: Facts,
  waits: Pick<OptimisticWaits, "apply" | "applyCounts">,
): Facts {
  const counts: NeedsYouCounts = {};
  for (const one of drawn.conversations.values())
    if (one.red) (counts[one.room] ??= {})[one.thread] = one.red;
  const red = waits.applyCounts(counts);
  let next: Map<string, Conversation> | null = null;
  for (const [key, one] of drawn.conversations) {
    const asks = waits.apply(one.asks),
      n = red[one.room]?.[one.thread] ?? 0;
    if (asks === one.asks && n === one.red) continue;
    (next ??= new Map(drawn.conversations)).set(key, {
      ...one,
      red: n,
      bold: n > 0 || one.bold,
      asks,
      mention: asks.some((wait) => wait.ref.startsWith("m")),
    });
  }
  for (const [room, threads] of Object.entries(red))
    for (const [thread, n] of Object.entries(threads)) {
      const key = conversationKey(room, thread);
      if (drawn.conversations.has(key)) continue;
      (next ??= new Map(drawn.conversations)).set(key, {
        ...blank(room, thread),
        red: n,
        bold: true,
      });
    }
  return next ? { ...drawn, conversations: next } : drawn;
}

/** The rooms as the personal session draws them (state/account.ts: the activity of an alert or a send a moment ago,
 *  `withActivity`; a rename, `roomMeta`) over the facts, until their writers send intents (`sent`, `arrived`, the
 *  room's fields). A room's main is at least as new as its drawn `updated_at`. Same object when it draws nothing. */
export function withRooms(
  drawn: Facts,
  books: readonly MeBook[] | null,
): Facts {
  if (!books) return drawn;
  let rooms: Map<string, MeBook> | null = null;
  let conversations: Map<string, Conversation> | null = null;
  for (const book of books) {
    if (drawn.rooms.get(book.id) === book) continue;
    (rooms ??= new Map(drawn.rooms)).set(book.id, book);
    const key = conversationKey(book.id, "main"),
      main = drawn.conversations.get(key);
    if (main && (book.updated_at ?? 0) > main.at)
      (conversations ??= new Map(drawn.conversations)).set(key, {
        ...main,
        at: book.updated_at ?? 0,
      });
  }
  return rooms
    ? {
        ...drawn,
        rooms,
        conversations: conversations ?? drawn.conversations,
      }
    : drawn;
}

/** What the app did to threads a moment ago, before the server's copies have it (state/account.ts): an alert's
 *  activity (`state.activity`), a dismissal (`threadDismissals`) and a thread marked done (`threadsDone`). */
export type ThreadMarks = {
  activity: Readonly<Record<string, number>>;
  dismissals: ReadonlyMap<string, ThreadDismissal>;
  done: ReadonlySet<string>;
};

/** The thread marks drawn over the facts, until their writers send intents (`arrived`, `dismiss`, `done`): an alert's
 *  thread is at least that new; a thread marked done is done; a dismissed one is dismissed, until something newer than
 *  what you saw when you dismissed it comes (a later line, or a mention after it). Same object when it draws
 *  nothing. */
export function withThreads(drawn: Facts, marks: ThreadMarks | null): Facts {
  if (!marks) return drawn;
  let next: Map<string, Conversation> | null = null;
  const edit = (key: string, change: (one: Conversation) => Conversation) => {
    const one = (next ?? drawn.conversations).get(key);
    if (!one) return;
    const changed = change(one);
    if (changed !== one)
      (next ??= new Map(drawn.conversations)).set(key, changed);
  };
  for (const [key, at] of Object.entries(marks.activity))
    edit(key, (one) =>
      one.head && at > one.head.ts
        ? {
            ...one,
            at: Math.max(one.at, at),
            head: { ...one.head, ts: at },
          }
        : one,
    );
  for (const key of marks.done)
    edit(key, (one) => (one.done ? one : { ...one, done: true }));
  for (const [key, action] of marks.dismissals)
    edit(key, (one) => {
      if (one.dismissed) return one;
      const hidden =
        action.confirmed ||
        ((one.head?.ts ?? one.at) <= action.at &&
          (one.head?.last?.id ?? 0) <= action.seenId &&
          !one.asks.some((wait) => {
            const id = Number(/^m(\d+)$/.exec(wait.ref)?.[1]);
            return Number.isSafeInteger(id) && id > action.seenId;
          }));
      return hidden ? { ...one, dismissed: true } : one;
    });
  return next ? { ...drawn, conversations: next } : drawn;
}

/** The conversations that the intents changed, by key: what the old shapes (state/account.ts `me` and `seen`) draw over
 *  the server's copy until every view reads the module. Empty when no intent draws. */
export function changes(
  server: Server,
  drawn: Facts,
): ReadonlyMap<string, Conversation> {
  const base = facts(server).conversations;
  const out = new Map<string, Conversation>();
  for (const [key, one] of drawn.conversations)
    if (base.get(key) !== one) out.set(key, one);
  return out;
}

export function createState(
  options: {
    clock?: ClientClock;
    /** Nothing confirmed an intent in CONFIRM_MS: read /api/me again, so the screen shows the server's copy. */
    reread?: () => void;
    /** The waits overlay drawn over the facts (withWaits). */
    waits?: Pick<OptimisticWaits, "subscribe" | "apply" | "applyCounts">;
  } = {},
) {
  const clock = options.clock ?? clientClock;
  const server = writable<Server>(EMPTY);
  const overlay = createOverlay<Intent>({
    clock,
    confirmed: (intent) => intent.confirmed(get(server)),
  });
  /** The newest intent of each key that is not answered yet: a newer one with the same key replaces it. */
  const pending = new Map<string, Child>();
  const timers = new Set<unknown>();
  let active = true;

  const waits = options.waits;
  /** What the module's intents change, before the waits overlay: what the old shapes draw (`changes`). */
  const own: Readable<Facts> = derived([server, overlay], ([value]) =>
    draw(value, overlay.values()),
  );
  /** The rooms as the personal session draws them (withRooms). */
  const books = writable<readonly MeBook[] | null>(null);
  /** The thread marks of the personal session (withThreads). */
  const marks = writable<ThreadMarks | null>(null);
  /** The facts every view reads. */
  const drawn: Readable<Facts> = derived(
    waits ? [own, books, marks, waits] : [own, books, marks],
    ([value, rooms, threads]) =>
      withThreads(
        withRooms(waits ? withWaits(value, waits) : value, rooms),
        threads,
      ),
  );

  function change(patch: (value: Server) => Server) {
    if (!active) return;
    const was = get(server),
      next = patch(was);
    if (next === was) return;
    server.set(next);
    overlay.sync();
  }

  /** Draws the intent at once. The caller sends and settles it (optimistic/index.ts): a refused one goes at once; an
   *  answered or lost one stays until a server copy confirms it, or CONFIRM_MS, and then /api/me is read again. A
   *  newer intent with the same key replaces it. */
  function hold(intent: Intent): Child {
    if (!active) return { settle() {} };
    pending.get(intent.key)?.settle("refused");
    const child = overlay.add(intent);
    pending.set(intent.key, child);
    return {
      settle(outcome) {
        // A newer intent with the same key replaced it: it is gone already.
        if (pending.get(intent.key) !== child) return;
        pending.delete(intent.key);
        child.settle(outcome);
        if (!active || outcome === "refused") return;
        const timer = clock.schedule(() => {
          timers.delete(timer);
          if (active && !intent.confirmed(get(server))) options.reread?.();
        }, CONFIRM_MS);
        timers.add(timer);
      },
    };
  }

  /** Draws the intent at once, sends it, and settles it with the answer (`hold`). */
  async function act(intent: Intent) {
    if (!active) return { outcome: "refused" as const };
    const child = hold(intent);
    const result = intent.send
      ? await attempt(() => intent.send!())
      : { outcome: "ok" as const };
    child.settle(result.outcome);
    return result;
  }

  return {
    server: { subscribe: server.subscribe } as Readable<Server>,
    drawn,
    /** A /api/me answer. Another account clears the threads, the room's copy and every intent. */
    setMe(me: MeResult | null) {
      const account = me?.email ?? null;
      if (active && account !== get(server).account) {
        overlay.clear();
        pending.clear();
        change(() => ({ ...EMPTY, account, me }));
      } else change((value) => (value.me === me ? value : { ...value, me }));
    },
    /** A page of /api/inbox/threads: each thread by key. With `stale`, the threads of that scope that the page does not
     *  have go (a first page). */
    setThreads(
      page: readonly InboxThread[],
      stale?: (thread: InboxThread) => boolean,
    ) {
      change((value) => {
        const threads = new Map(value.threads);
        const keep = new Set<string>();
        let changed = false;
        for (const thread of page) {
          const key = conversationKey(thread.book_id, thread.thread);
          keep.add(key);
          // The same thread keeps its object when nothing in it changed (the lists keep their rows).
          const was = threads.get(key);
          if (was && JSON.stringify(was) === JSON.stringify(thread)) continue;
          threads.set(key, thread);
          changed = true;
        }
        if (stale)
          for (const [key, thread] of threads)
            if (!keep.has(key) && stale(thread)) {
              threads.delete(key);
              changed = true;
            }
        return changed ? { ...value, threads } : value;
      });
    },
    /** The open room (root-room session). */
    setRoom(room: Room | null) {
      change((value) => (value.room === room ? value : { ...value, room }));
    },
    /** The rooms as the personal session draws them (withRooms). */
    setRooms(next: readonly MeBook[] | null) {
      if (active && get(books) !== next) books.set(next);
    },
    /** The thread marks as the personal session draws them (withThreads). */
    setMarks(next: ThreadMarks | null) {
      const was = get(marks);
      if (
        active &&
        (was?.activity !== next?.activity ||
          was?.dismissals !== next?.dismissals ||
          was?.done !== next?.done)
      )
        marks.set(next);
    },
    setOnline(next: Readonly<Record<string, boolean>>) {
      change((value) =>
        value.online === next ? value : { ...value, online: next },
      );
    },
    hold,
    act,
    changes: derived([server, own], ([value, facts]) =>
      changes(value, facts),
    ) as Readable<ReadonlyMap<string, Conversation>>,
    badge: (scope: Scope) => derived(drawn, (value) => badge(value, scope)),
    threadRows: (scope: Scope) =>
      derived(drawn, (value) => threadRows(value, scope)),
    roomRows: (scope: Scope, open: string | null = null) =>
      derived(drawn, (value) => roomRows(value, scope, open)),
    readPoint: (room: string, thread: string) =>
      derived(drawn, (value) => readPoint(value, room, thread)),
    online: (email: string) => derived(server, (value) => online(value, email)),
    dispose() {
      if (!active) return;
      active = false;
      for (const timer of timers) clock.cancel(timer);
      timers.clear();
      pending.clear();
      overlay.clear();
    },
  };
}
export type StateModule = ReturnType<typeof createState>;
