// The state module: the one place that keeps the server's copies (the account's /api/me, the Inbox's threads, the open
// room, presence) and the intents drawn over them. Every view reads its facts here (shared/state/select.ts) and
// sends its changes here (intents.ts): every optimistic change of account facts (a read, a send, an alert's
// activity, a dismissal, done, a resolved wait, a star, a rename, the rail) is one intent, and no view keeps a draw of
// its own. The views that read the personal session's `me` see the same: it draws the facts' rooms and what the
// intents changed (`changes`).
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
  Scope,
  Server,
} from "../../../shared/state/types";
import type { Room } from "../../../shared/room";
import { epicStatus } from "../../../shared/epicStatus";
import { since } from "./intents";
import type { InboxThread, MeResult } from "../../../shared/schemas";

export type { Facts, Intent, Scope, Server };

const EMPTY: Server = {
  account: null,
  me: null,
  threads: new Map(),
  room: null,
  online: {},
  dismissed: new Map(),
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
  /** The thread's own read point, from the Inbox's page: a look from the Inbox reads the thread and not the room. */
  const threadPoint = (value: Server, room: string, thread: string) =>
    value.threads.get(conversationKey(room, thread))?.read_id ?? 0;
  const pointNow = (room: string, thread = "main") => {
    const value = get(drawn);
    return !savedMe && value.conversations.has(`${room}/main`)
      ? Math.max(
          readPoint(value, room, "main"),
          threadPoint(get(server), room, thread),
        )
      : undefined;
  };
  let openedAt: {
    room: string;
    point: number | undefined;
    server: Server;
  } | null = null;
  /** The account's facts are its saved copy: its read points are older than the server's. */
  let savedMe = false;

  const waits = options.waits;
  /** What the module's intents change, before the waits overlay: what the old shapes draw (`changes`). */
  const own: Readable<Facts> = derived([server, overlay], ([value]) =>
    draw(value, overlay.values()),
  );
  /** The facts every view reads. */
  const drawn: Readable<Facts> = waits
    ? derived([own, waits], ([value]) => withWaits(value, waits))
    : own;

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
    // The newer one draws before the older one goes: the screen never shows the server's copy between the two.
    const older = pending.get(intent.key);
    const child = overlay.add(intent);
    pending.set(intent.key, child);
    older?.settle("refused");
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
    /** A /api/me answer. Another account clears the threads, the room's copy and every intent. `saved`: the
     *  account's saved copy (state/accountCache.ts), drawn before the first /api/me answer. */
    setMe(me: MeResult | null, saved = false) {
      savedMe = saved && !!me;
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
    /** The open room (root-room session). Its threads' state is newer than the Inbox's pages: a thread done or
     *  reopened there is so in the thread map too, also once you leave the room. */
    setRoom(room: Room | null) {
      change((value) => {
        if (value.room === room) return value;
        let threads: Map<string, InboxThread> | null = null;
        for (const epic of room?.epics ?? []) {
          const key = conversationKey(room!.id, epic.id),
            head = value.threads.get(key);
          if (!head) continue;
          const status: string = epicStatus(epic),
            done = status === "done";
          if (head.done === done && head.status === status) continue;
          (threads ??= new Map(value.threads)).set(key, {
            ...head,
            done,
            status,
          });
        }
        return { ...value, room, threads: threads ?? value.threads };
      });
    },
    /** The server dismissed (room, thread) for you (a `thread.dismiss` answer, at its `dismiss_revision`). */
    setDismissed(room: string, thread: string, revision: number) {
      change((value) => {
        const key = conversationKey(room, thread);
        if (value.dismissed.get(key) === revision) return value;
        return {
          ...value,
          dismissed: new Map(value.dismissed).set(key, revision),
        };
      });
    },
    /** Now, for an activity intent (`sent`, `arrived`): newer than every conversation drawn, so it goes to the top
     *  even when this device's clock is behind the server's; with what the server's copies had then. */
    activity(room: string, thread: string) {
      const value = get(drawn);
      let at = Date.now();
      for (const one of value.conversations.values())
        at = Math.max(at, one.at + 1);
      for (const one of value.rooms.values())
        at = Math.max(at, (one.updated_at ?? 0) + 1);
      return { at, since: since(get(server), room, thread) };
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
    /** A room opens (the root room session's `onOpen`, before this open reads anything): its read point now is where
     *  its unread line goes (`openedReadPoint`). Your reads a moment ago count; this open's do not. */
    opened(room: string) {
      openedAt = { room, point: pointNow(room), server: get(server) };
    },
    /** The read point that a thread would have if the room opened now. */
    pointNow,
    /** The newest message ids that the account knows, in the room and in the thread: a copy of the room without them is
     *  behind (chat-viewport `lacksNews`). `room` 0: the room has nothing unread, or its news is in another thread. */
    newest(room: string, thread: string) {
      const value = get(server),
        book = facts(value).rooms.get(room),
        last = Math.max(book?.last_human_id ?? 0, book?.last_agent_id ?? 0),
        row = value.threads.get(conversationKey(room, thread));
      // The Inbox has the room's newest message: then its row of this thread is as new.
      const elsewhere =
        !!row &&
        [...value.threads.values()].some(
          (one) => one.book_id === room && (one.last?.id ?? 0) >= last,
        );
      return {
        room: elsewhere || last <= (book?.read_id ?? 0) ? 0 : last,
        thread: row?.last?.id ?? 0,
      };
    },
    /** The read point of the room as it opened (`opened`). A room the account did not know then (a reload: /api/me
     *  came after the room): the server's read point, without this open's read. Undefined while nobody knows it. */
    openedReadPoint(room: string, thread = "main") {
      if (openedAt?.room !== room || openedAt.point === undefined) {
        if (savedMe) return undefined;
        const value = get(server);
        if (!facts(value).conversations.has(`${room}/main`)) return undefined;
        // Kept: a thread that opens later does not take the reads since.
        openedAt = {
          room,
          point: readPoint(facts(value), room, "main"),
          server: value,
        };
      }
      return Math.max(
        openedAt.point!,
        threadPoint(openedAt.server, room, thread),
      );
    },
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
