// The state module: the one place that keeps the server's copies (the account's /api/me, the Inbox's threads, the open
// room, presence) and the intents drawn over them. Every view will read its facts here (shared/state/select.ts) and
// send its changes here (intents.ts). Today it only follows the copies: no view reads it yet.
import { derived, get, writable, type Readable } from "svelte/store";
import { clientClock, type ClientClock } from "../../lib/client/clock";
import { attempt, CONFIRM_MS, createOverlay, type Child } from "../optimistic";
import { conversationKey, facts } from "../../../shared/state/facts";
import {
  badge,
  online,
  readPoint,
  roomRows,
  threadRows,
} from "../../../shared/state/select";
import type { Facts, Intent, Scope, Server } from "../../../shared/state/types";
import type { Room } from "../../../shared/room";
import type { InboxThread, MeResult } from "../../../shared/schemas";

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

export function createState(
  options: {
    clock?: ClientClock;
    /** Nothing confirmed an intent in CONFIRM_MS: read /api/me again, so the screen shows the server's copy. */
    reread?: () => void;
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

  const drawn: Readable<Facts> = derived([server, overlay], ([value]) =>
    draw(value, overlay.values()),
  );

  function change(patch: (value: Server) => Server) {
    if (!active) return;
    const was = get(server),
      next = patch(was);
    if (next === was) return;
    server.set(next);
    overlay.sync();
  }

  /** Draws the intent at once, sends it, and settles it with the answer (optimistic/index.ts): a refused one goes at
   *  once; an answered or lost one stays until a server copy confirms it, or CONFIRM_MS. */
  async function act(intent: Intent) {
    if (!active) return { outcome: "refused" as const };
    pending.get(intent.key)?.settle("refused");
    const child = overlay.add(intent);
    pending.set(intent.key, child);
    const result = intent.send
      ? await attempt(() => intent.send!())
      : { outcome: "ok" as const };
    if (pending.get(intent.key) === child) pending.delete(intent.key);
    child.settle(result.outcome);
    if (active && result.outcome !== "refused") {
      const timer = clock.schedule(() => {
        timers.delete(timer);
        if (active && !intent.confirmed(get(server))) options.reread?.();
      }, CONFIRM_MS);
      timers.add(timer);
    }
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
        for (const thread of page) {
          const key = conversationKey(thread.book_id, thread.thread);
          keep.add(key);
          threads.set(key, thread);
        }
        if (stale)
          for (const [key, thread] of threads)
            if (!keep.has(key) && stale(thread)) threads.delete(key);
        return { ...value, threads };
      });
    },
    /** The open room (root-room session). */
    setRoom(room: Room | null) {
      change((value) => (value.room === room ? value : { ...value, room }));
    },
    setOnline(next: Readonly<Record<string, boolean>>) {
      change((value) =>
        value.online === next ? value : { ...value, online: next },
      );
    },
    act,
    badge: (scope: Scope) => derived(drawn, (value) => badge(value, scope)),
    threadRows: (scope: Scope) =>
      derived(drawn, (value) => threadRows(value, scope)),
    roomRows: (scope: Scope) =>
      derived(drawn, (value) => roomRows(value, scope)),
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
