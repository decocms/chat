// The door of the thread prefetch (docs/architecture.md, "The thread prefetch"). This file is all that a person
// without the flag `thread_prefetch` gets: the rest is a chunk of its own, loaded when /api/me says the flag is on.
import type { Room } from "../../../shared/room";
import type { MeResult } from "../../../shared/schemas";
import type { MessagesByIds } from "../../../shared/replica/sync";
import type { RoomNotice } from "../home/connection";
import type { RootRoomSnapshot } from "../root-room/session";
import type { PrefetchEnvironment, ThreadPrefetch } from "./prefetch";

export const WINDOWS_DB = "deco-thread-windows";
/** This browser has (or had) saved windows: a sign-out, or the flag going off, deletes them without the chunk. */
const MARK = "deco-thread-prefetch";
/** The app settles first: the page's own reads and first frames come before any prefetch. */
export const START_MS = 2_000;

export function createPrefetchGate(options: {
  idb: IDBFactory | undefined;
  storage: Pick<Storage, "getItem" | "setItem"> | null;
  schedule(fn: () => void, ms: number): unknown;
  environment: Omit<PrefetchEnvironment, "account" | "idb" | "schedule">;
  load?: () => Promise<{
    createThreadPrefetch(env: PrefetchEnvironment): ThreadPrefetch;
  }>;
}) {
  const load = options.load ?? (() => import("./prefetch"));
  let account: string | null = null,
    inner: ThreadPrefetch | null = null,
    epoch = 0;
  // What /realtime said while the chunk was on its way (its catch-up after a reload comes then).
  let early: RoomNotice[] = [],
    lost = false,
    answered = false,
    rooms: readonly string[] | null = null;
  function stop() {
    epoch++;
    account = null;
    inner?.stop();
    inner = null;
    early = [];
    lost = false;
  }
  function wipe() {
    try {
      if (options.storage && options.storage.getItem(MARK) !== "1") return;
      options.storage?.setItem(MARK, "0");
    } catch {
      /* No storage: nothing says that there is no copy, so it is deleted. */
    }
    try {
      options.idb?.deleteDatabase(WINDOWS_DB);
    } catch {
      /* No database. */
    }
  }
  const guarded = <T>(fallback: T, fn: (value: ThreadPrefetch) => T): T => {
    if (!inner) return fallback;
    try {
      return fn(inner);
    } catch {
      return fallback;
    }
  };
  return {
    /** An /api/me answer (never the account's saved copy): the flag starts or stops it. */
    follow(me: MeResult) {
      const want = me.flags?.thread_prefetch ? me.email : null;
      // The flag went off while the app was closed: the copies of the last page go (nothing to do without its mark).
      if (!answered && !want) wipe();
      answered = true;
      if (want === account) return;
      const had = account;
      stop();
      if (!want || (had && had !== want)) wipe();
      if (!want) return;
      account = want;
      const mine = epoch;
      options.schedule(() => {
        if (mine !== epoch) return;
        try {
          options.storage?.setItem(MARK, "1");
        } catch {
          /* wipe() then always deletes. */
        }
        load().then(
          (module) => {
            if (mine !== epoch) return;
            inner = module.createThreadPrefetch({
              ...options.environment,
              account: want,
              idb: options.idb,
              schedule: options.schedule,
            });
            if (rooms) inner.keep(rooms);
            if (lost) inner.resync();
            for (const notice of early) inner.notice(notice);
            early = [];
          },
          () => {},
        );
      }, START_MS);
    },
    stop,
    /** A sign-out, an ended session or another account: nothing more is written, and the copies go. */
    clear() {
      stop();
      wipe();
    },
    fill: (room: Room, thread: string) =>
      guarded(room, (value) => value.fill(room, thread)),
    look: (room: Room, thread: string) =>
      guarded(room, (value) => value.look(room, thread)),
    window: (room: string, thread: string) =>
      guarded(null, (value) => value.window(room, thread)),
    notice(notice: RoomNotice) {
      if (account && !inner && notice.change !== "state") {
        if (early.length < 500) early.push(notice);
        else lost = true;
      }
      guarded(undefined, (value) => value.notice(notice));
    },
    /** Before a read by id is asked; its answer brings it back (`read`). */
    mark: () => guarded(0, (value) => value.mark()),
    read: (room: string, read: MessagesByIds, asked: number) =>
      guarded(undefined, (value) => value.read(room, read, asked)),
    resync() {
      if (account && !inner) lost = true;
      guarded(undefined, (value) => value.resync());
    },
    shown: (snapshot: RootRoomSnapshot) =>
      guarded(undefined, (value) => value.shown(snapshot)),
    /** Your rooms: the windows of the others go. */
    keep(list: readonly string[]) {
      rooms = list;
      guarded(undefined, (value) => value.keep(list));
    },
    /** Before a read of a whole room is asked; an allowed one brings it back (`authorized`). */
    asking: () => guarded(null, (value) => value.asking()),
    authorized: (
      room: string,
      asked: ReturnType<ThreadPrefetch["asking"]> | null,
    ) => guarded(undefined, (value) => value.authorized(room, asked)),
    /** The room left the screen because you are not in it. */
    lose: (room: string) => guarded(undefined, (value) => value.lose(room)),
    wake: () => guarded(undefined, (value) => value.wake()),
  };
}
export type PrefetchGate = ReturnType<typeof createPrefetchGate>;
