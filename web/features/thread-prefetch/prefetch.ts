// The thread prefetch (docs/architecture.md, "The thread prefetch"): the newest messages of the threads you are most
// likely to open are read while the app is idle, so a click draws them in its first frame. It only adds: the room
// session, its socket, the sends and the older pages work as without it, and any failure here is "no saved window".
import {
  ContentErrorCode,
  type ContentRpcClient,
} from "../../../shared/contentRpc";
import type { Room, RoomEvent } from "../../../shared/room";
import {
  messageEvents,
  readByIds,
  type MessagesByIds,
} from "../../../shared/replica/sync";
import type { RoomNotice } from "../home/connection";
import type { RootRoomSnapshot } from "../root-room/session";
import type { Server } from "../../../shared/state/types";
import { prefetchCandidates } from "./candidates";
import { createWindowStore, windowKey, type ThreadWindow } from "./store";
import { checkEvents, fillRoom, takeRead } from "./window";

export type Candidate = {
  room: string;
  thread: string;
  /** The thread's newest message, when the list knows it. */
  lastId?: number;
  /** Its last activity (ms, the server's clock). */
  at: number;
};
export type PrefetchEnvironment = {
  account: string;
  idb: IDBFactory | undefined;
  rpc: ContentRpcClient;
  schedule(fn: () => void, ms: number): unknown;
  now?(): number;
  /** The app's copies (web/features/state): the lists that say which threads you are likely to open. */
  server(): Server;
  /** The page is seen, online, and the connection does not ask to save data. */
  allowed(): boolean;
  /** The open room (root-room session). */
  open(): RootRoomSnapshot;
  /** Events for the open room, as if the server had sent them. */
  merge(roomId: string, events: RoomEvent[]): void;
  /** Saves a room that this device never opened. True: it is saved now, or it was. */
  warm(roomId: string, thread: string, alive: () => boolean): Promise<boolean>;
  /** The server says you are not in this room. */
  denied(roomId: string): void;
  /** Browser RUM: the thread that opens had its messages here, or not. */
  opened?(roomId: string, thread: string, hit: boolean): void;
};

export const LIMITS = {
  /** Windows kept, and threads wanted at a time. */
  windows: 24,
  threads: 16,
  /** Rooms never opened on this device that are read whole, for each page. */
  rooms: 4,
  page: 60,
  parallel: 2,
  /** Per hour: requests, and characters of messages (about 2 MB). */
  requests: 120,
  chars: 2_000_000,
  /** Between two passes. */
  passMs: 15_000,
  maxBackoffMs: 10 * 60_000,
  /** A thread with this many messages in the room opens full already. */
  screen: 60,
} as const;

export function createThreadPrefetch(env: PrefetchEnvironment) {
  const now = env.now ?? Date.now;
  const store = createWindowStore(env.idb, now);
  const windows = new Map<string, ThreadWindow>();
  /** Messages that changed and were not read yet, by room: a window with one of them is not drawn. */
  const unseen = new Map<string, Set<number>>();
  /** Reads that landed while a window was on its way: it can be older than them. */
  const flights = new Map<string, MessagesByIds[]>();
  const warmed = new Set<string>();
  /** Threads with no message for you, at that activity; and rooms that refused you: not asked again for it. */
  const empty = new Map<string, number>();
  const refused = new Set<string>();
  const dirty = new Set<string>();
  let dead = false,
    ready = false,
    timer = false,
    running = false,
    again = false,
    saving = false,
    failures = 0,
    hour = { start: now(), requests: 0, chars: 0 },
    drawn: { room: string; thread: string } | null = null;

  function save(key: string) {
    dirty.add(key);
    if (saving) return;
    saving = true;
    env.schedule(() => {
      saving = false;
      if (dead) return;
      const keys = [...dirty];
      dirty.clear();
      void store.put(
        keys.flatMap((k) => windows.get(k) ?? []),
        keys.filter((k) => !windows.has(k)),
      );
    }, 1000);
  }
  function set(key: string, window: ThreadWindow | null) {
    if (window?.messages.length) windows.set(key, window);
    else windows.delete(key);
    save(key);
  }
  function forget(room: string) {
    unseen.delete(room);
    for (const [key, window] of windows)
      if (window.room === room) set(key, null);
    // A window on its way for this room is not kept.
    for (const key of flights.keys())
      if (key.startsWith(`${room}/`)) flights.delete(key);
  }
  const spend = (chars: number) => {
    hour.requests++;
    hour.chars += chars;
  };
  const broke = () => {
    if (now() - hour.start > 3_600_000)
      hour = { start: now(), requests: 0, chars: 0 };
    return hour.requests >= LIMITS.requests || hour.chars >= LIMITS.chars;
  };

  /** One thread's newest page. False: stop this pass (no answer). */
  async function fetchWindow(c: Candidate): Promise<boolean> {
    const key = windowKey(c.room, c.thread),
      reads: MessagesByIds[] = [];
    flights.set(key, reads);
    const out = await env.rpc.call("messages.list", {
      room: c.room,
      thread: c.thread,
      limit: LIMITS.page,
    });
    const mine = flights.get(key) === reads;
    if (mine) flights.delete(key);
    if (dead) return false;
    if (!out.ok) {
      spend(0);
      if (out.error.code !== ContentErrorCode.FORBIDDEN) return false;
      forget(c.room);
      refused.add(c.room);
      env.denied(c.room);
      return true;
    }
    spend(JSON.stringify(out.result.items).length);
    if (!mine) return true;
    if (!out.result.items.length) empty.set(key, c.at);
    let window: ThreadWindow = {
      key,
      account: env.account,
      room: c.room,
      thread: c.thread,
      messages: out.result.items,
      acks: out.result.acks,
      at: c.at,
      savedAt: now(),
    };
    for (const read of reads) window = takeRead(window, read);
    set(key, window);
    return true;
  }
  /** The messages that changed in rooms that have a window, when nobody else read them (a room not saved here). */
  async function readUnseen(): Promise<boolean> {
    for (const [room, ids] of unseen) {
      if (![...windows.values()].some((window) => window.room === room)) {
        unseen.delete(room);
        continue;
      }
      if (broke()) return true;
      const got = await readByIds(env.rpc, room, [...ids]);
      if (dead || !got) return false;
      spend(JSON.stringify(got.messages).length);
      read(room, got);
    }
    return true;
  }
  const wants = (c: Candidate) => {
    const { room, thread } = env.open();
    if (room?.id === c.room) {
      // The thread on screen is the room's; one that the room has whole or that fills the screen needs no window.
      if (thread === c.thread || room.full?.includes(c.thread)) return false;
      let have = 0;
      for (const m of room.messages) if (m.thread === c.thread) have++;
      if (have >= LIMITS.screen) return false;
    }
    const key = windowKey(c.room, c.thread),
      window = windows.get(key);
    if (!window) return !refused.has(c.room) && (empty.get(key) ?? -1) < c.at;
    return c.lastId !== undefined
      ? c.lastId > window.messages.at(-1)!.id || window.at < 0
      : c.at > window.at;
  };
  /** How long to wait for the next pass, or null: until something changes. */
  async function pass(): Promise<number | null> {
    if (!ready || !env.allowed() || broke()) return 2 * LIMITS.passMs;
    let ok = await readUnseen();
    const list = prefetchCandidates(env.server()).slice(0, LIMITS.threads);
    const queue = ok ? list.filter(wants) : [];
    await Promise.all(
      Array.from({ length: LIMITS.parallel }, async () => {
        for (let c = queue.shift(); c; c = queue.shift()) {
          if (dead || !ok || broke() || !env.allowed()) return;
          if (!(await fetchWindow(c))) ok = false;
        }
      }),
    );
    for (const c of list) {
      if (dead || !ok || broke() || !env.allowed()) break;
      if (refused.has(c.room)) continue;
      if (warmed.has(c.room) || warmed.size >= LIMITS.rooms) continue;
      if (env.open().roomId === c.room) continue;
      warmed.add(c.room);
      spend(0);
      if (!(await env.warm(c.room, c.thread, () => !dead))) ok = false;
    }
    if (dead) return null;
    trim(list);
    failures = ok ? 0 : failures + 1;
    return ok
      ? null
      : Math.min(LIMITS.maxBackoffMs, LIMITS.passMs * 2 ** (failures - 1));
  }
  /** The oldest windows that no list wants go first. */
  function trim(list: readonly Candidate[]) {
    if (windows.size <= LIMITS.windows) return;
    const wanted = new Set(list.map((c) => windowKey(c.room, c.thread)));
    const old = [...windows.values()].sort(
      (a, b) =>
        Number(wanted.has(a.key)) - Number(wanted.has(b.key)) ||
        a.savedAt - b.savedAt,
    );
    for (const window of old.slice(0, windows.size - LIMITS.windows))
      set(window.key, null);
  }
  function next(ms: number) {
    if (dead || timer) return;
    // Something changed during a pass: another one follows it.
    if (running) {
      again = true;
      return;
    }
    timer = true;
    env.schedule(() => {
      timer = false;
      if (dead) return;
      running = true;
      let wait: number | null = null;
      void pass()
        .then((ms) => (wait = ms))
        // A bug here is only "no window".
        .catch(() => (wait = LIMITS.maxBackoffMs))
        .finally(() => {
          running = false;
          if (wait !== null) next(wait);
          else if (again) next(LIMITS.passMs);
          again = false;
        });
    }, ms);
  }

  /** The room session read these messages (a live message, an edit): the windows have them too. */
  function read(room: string, got: MessagesByIds) {
    const waiting = unseen.get(room);
    for (const m of got.messages) waiting?.delete(m.id);
    for (const id of got.missing) waiting?.delete(id);
    if (waiting && !waiting.size) unseen.delete(room);
    for (const [key, reads] of flights)
      if (key.startsWith(`${room}/`)) reads.push(got);
    for (const [key, window] of windows) {
      if (window.room !== room) continue;
      const taken = takeRead(window, got);
      if (taken !== window) set(key, taken);
    }
  }

  /** The window drawn a moment ago against the server: an edit, a reaction or a line that it missed. */
  async function check(snapshot: RootRoomSnapshot) {
    const { roomId, thread, generation, room: before } = snapshot;
    if (!roomId || !before) return;
    let cursor: string | undefined;
    const newest = windows.get(windowKey(roomId, thread))?.messages.at(-1)?.id;
    // A page that does not reach the window leaves a gap: it goes on, a few pages at most.
    for (let n = 0; n < 5; n++) {
      const out = await env.rpc.call("messages.list", {
        room: roomId,
        thread,
        limit: LIMITS.page,
        ...(cursor ? { cursor } : {}),
      });
      if (dead) return;
      if (!out.ok) {
        if (out.error.code === ContentErrorCode.FORBIDDEN) {
          forget(roomId);
          env.denied(roomId);
        }
        return;
      }
      const now = env.open();
      if (now.generation !== generation || !now.room) return;
      const { items, acks, nextCursor, hasMore } = out.result;
      const {
        missing,
        changed,
        acks: fresh,
      } = checkEvents(before, now.room, {
        thread,
        messages: items,
        acks,
      });
      // The page has every line from its first on: one drawn here that it lacks moved to another thread, or went.
      const first = items[0]?.id ?? Infinity,
        there = new Set(items.map((m) => m.id)),
        was = new Set(before.messages);
      const gone = now.room.messages.filter(
        (m) =>
          m.thread === thread &&
          m.id >= first &&
          m.id <= (items.at(-1)?.id ?? 0) &&
          !there.has(m.id) &&
          was.has(m),
      );
      const moved = gone.length
        ? await readByIds(
            env.rpc,
            roomId,
            gone.map((m) => m.id),
          )
        : null;
      if (dead || env.open().generation !== generation) return;
      const edits = [...changed, ...(moved?.messages ?? [])].flatMap((m) =>
        messageEvents(m).filter((event) => event.t !== "msg"),
      );
      env.merge(roomId, [
        ...(missing.length
          ? [{ t: "older" as const, thread, messages: missing, more: hasMore }]
          : []),
        ...(fresh.length ? [{ t: "ackRows" as const, acks: fresh }] : []),
        ...edits,
        // Not there for you any more: it draws as a deleted one until the room is read again.
        ...(moved?.missing ?? []).map((id) => ({
          t: "msgEdit" as const,
          id,
          text: "",
          deleted: Date.now(),
        })),
      ]);
      if (!newest || first <= newest || !hasMore || !nextCursor) return;
      cursor = nextCursor;
    }
  }

  void store.load(env.account).then((rows) => {
    if (dead) return;
    // What a live read already brought is newer than the disk's.
    for (const row of rows)
      if (!windows.has(row.key)) windows.set(row.key, row);
    ready = true;
    next(0);
  });

  return {
    /** The room with the saved messages of the thread that opens, before its first frame. */
    fill(room: Room, thread: string): Room {
      if (dead || room.me !== env.account || thread.startsWith("pre:"))
        return room;
      const window = windows.get(windowKey(room.id, thread));
      const changed = unseen.get(room.id);
      const usable =
        window && !(changed && window.messages.some((m) => changed.has(m.id)));
      const next = usable ? fillRoom(room, window) : room;
      if (next !== room) {
        drawn = { room: room.id, thread };
        env.opened?.(room.id, thread, true);
      } else if (!room.full?.includes(thread)) {
        const have = new Set<number>();
        for (const m of room.messages) if (m.thread === thread) have.add(m.id);
        // The same thread again, with its window already in the room, is no miss.
        const drawn = usable && window.messages.every((m) => have.has(m.id));
        if (!drawn && have.size < LIMITS.screen)
          env.opened?.(room.id, thread, false);
      }
      return next;
    },
    shown(snapshot: RootRoomSnapshot) {
      if (!drawn) return;
      if (snapshot.roomId !== drawn.room || snapshot.thread !== drawn.thread) {
        drawn = null;
        return;
      }
      if (snapshot.phase !== "live") return;
      drawn = null;
      void check(snapshot).catch(() => {});
    },
    notice(notice: RoomNotice) {
      if (notice.change === "state") return;
      const ids = unseen.get(notice.book) ?? new Set<number>();
      for (const id of notice.ids) ids.add(id);
      unseen.set(notice.book, ids);
      // Too many to read one by one: its windows are read again when a list wants them.
      if (ids.size > 200) forget(notice.book);
      this.wake();
    },
    read,
    /** The server's log lost our place: every window may lack something. It still draws (it is checked then). */
    resync() {
      unseen.clear();
      for (const [key, window] of windows)
        windows.set(key, { ...window, at: -1 });
      this.wake();
    },
    keep(rooms: readonly string[]) {
      const mine = new Set(rooms);
      for (const room of new Set([...windows.values()].map((w) => w.room)))
        if (!mine.has(room)) forget(room);
    },
    forget,
    wake: () => next(LIMITS.passMs),
    stop() {
      dead = true;
      windows.clear();
      unseen.clear();
      flights.clear();
      store.close();
    },
  };
}
export type ThreadPrefetch = ReturnType<typeof createThreadPrefetch>;
