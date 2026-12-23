// The thread prefetch (docs/architecture.md, "The thread prefetch"): the newest messages of the threads you are most
// likely to open are read while the app is idle, so a click draws them in its first frame. It only adds: the room
// session, its socket, the sends and the older pages work as without it, and any failure here is "no saved window".
import {
  ContentErrorCode,
  type ContentRpcClient,
} from "../../../shared/contentRpc";
import type { Message, Room, RoomEvent } from "../../../shared/room";
import {
  messageEvents,
  readByIds,
  type MessagesByIds,
} from "../../../shared/replica/sync";
import type { RoomNotice } from "../home/connection";
import type { RootRoomSnapshot } from "../root-room/session";
import type { Server } from "../../../shared/state/types";
import { prefetchCandidates } from "./candidates";
import { WINDOWS_DB } from "./gate";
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
  /** The server says you are not in this room (this tab or another one heard it): it leaves the screen, and its saved
   *  copy goes. */
  denied(roomId: string): void;
  /** The windows came from the disk, one was read, or one went: a loading screen that draws one looks again. */
  changed?(): void;
  /** Browser RUM: the thread that opens had its messages here, or not. */
  opened?(roomId: string, thread: string, hit: boolean): void;
  /** The other tabs of this browser. */
  tabs?(): Tabs | null;
};
type Watch = { room: string | null; reads: [string, MessagesByIds][] };
type Tabs = Pick<BroadcastChannel, "postMessage" | "close" | "onmessage">;
/** A room that you lost, from one tab to the others. */
type Lost = {
  account: string;
  lost: string;
  /** When the refused read was asked (Date.now). A tab of the first version does not say it. */
  asked?: number;
};
/** A place in this tab's order, and its time for the other tabs. */
type Moment = { step: number; at: number };
const browserTabs = (): Tabs | null =>
  typeof BroadcastChannel === "undefined"
    ? null
    : new BroadcastChannel(WINDOWS_DB);

export const LIMITS = {
  /** Windows kept, and threads wanted at a time. */
  windows: 24,
  threads: 16,
  page: 60,
  parallel: 2,
  /** Per hour: requests, and characters of messages (about 2 MB). */
  requests: 120,
  chars: 2_000_000,
  /** Between two passes. */
  passMs: 15_000,
  /** Before a pass for a list or a room that just came: on a phone, the tap comes soon after it. */
  soonMs: 1_000,
  maxBackoffMs: 10 * 60_000,
  /** A thread with this many messages in the room opens full already. */
  screen: 60,
} as const;

/** These messages with the reads that landed after they were asked. */
function laterReads(messages: Message[], watch: Watch, room: string) {
  const rows = new Map(messages.map((m) => [m.id, m]));
  for (const [of, got] of watch.reads) {
    if (of !== room) continue;
    for (const id of got.missing) rows.delete(id);
    for (const m of got.messages) if (rows.has(m.id)) rows.set(m.id, m);
  }
  return [...rows.values()];
}

export function createThreadPrefetch(env: PrefetchEnvironment) {
  const now = env.now ?? Date.now;
  const store = createWindowStore(env.idb, now);
  const windows = new Map<string, ThreadWindow>();
  /** Messages that changed and were not read yet, by room, with the place of the change in what this tab heard: a
   *  window with one of them is not drawn. A read answers only for the changes heard before it was asked. */
  const unseen = new Map<string, Map<number, number>>();
  let heard = 0;
  /** Reads that landed while a window was on its way: it can be older than them. */
  const flights = new Map<string, MessagesByIds[]>();
  /** The same for the checks of a drawn window, and for the windows of the disk until they are here. */
  const watches = new Set<Watch>();
  const early: Watch = { room: null, reads: [] };
  watches.add(early);
  /** Threads with no message for you, at that activity; and rooms that refused you: not asked again for it. */
  const empty = new Map<string, number>();
  const refused = new Map<string, Moment>();
  let step = 0;
  const moment = (): Moment => ({ step: ++step, at: now() });
  /** What is newer than a refusal asked before it: the last read of a room that the server allowed, and when the room
   *  on screen opened. `born`: this tab knows nothing from before. */
  const born = moment();
  const proofs = new Map<string, Moment>();
  let opening = {
    room: env.open().roomId,
    generation: env.open().generation,
    ...born,
  };
  /** Rooms with a doubt on its way to the server. True: another doubt came meanwhile. */
  const asking = new Map<string, boolean>();
  const dirty = new Set<string>();
  /** Your rooms as /api/me last said. */
  let rooms: ReadonlySet<string> | null = null;
  const tabs = (env.tabs ?? browserTabs)();
  let dead = false,
    ready = false,
    timer: { ms: number } | null = null,
    seen = "",
    running = false,
    again: number | null = null,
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
    if (window?.messages.length && !refused.has(window.room))
      windows.set(key, window);
    else windows.delete(key);
    save(key);
    env.changed?.();
  }
  function forget(room: string) {
    unseen.delete(room);
    for (const [key, window] of windows)
      if (window.room === room) set(key, null);
    // A window on its way for this room is not kept.
    for (const key of flights.keys())
      if (key.startsWith(`${room}/`)) flights.delete(key);
  }
  /** The server let you read this room, in a read asked at `asked`. */
  function authorized(room: string, asked?: Moment | null) {
    const lost = refused.get(room);
    if (lost && asked && asked.step > lost.step) {
      refused.delete(room);
      next(LIMITS.passMs);
    }
    proofs.set(room, moment());
  }
  /** A read of this room was refused. It can be an old answer: you came back to the room after it was asked. Then a
   *  read asked now decides. `asked.step` is this tab's order; another tab's word has only the time. */
  function refusal(room: string, asked: { step?: number; at: number }) {
    if (dead || refused.has(room)) return;
    const newer = [
      born,
      proofs.get(room),
      opening.room === room && opening,
    ].some(
      (m) =>
        m &&
        (asked.step === undefined ? m.at >= asked.at : m.step > asked.step),
    );
    if (newer) void ask(room);
    else lose(room, asked.at);
  }
  async function ask(room: string) {
    // One at a time; what is told meanwhile can be newer than its answer.
    if (asking.has(room)) return void asking.set(room, true);
    asking.set(room, false);
    const asked = moment();
    spend(0);
    const out = await env.rpc
      .call("messages.list", {
        room,
        thread: "main",
        limit: 1,
      })
      .catch(() => null);
    const again = asking.get(room);
    asking.delete(room);
    if (dead) return;
    if (out?.ok) authorized(room, asked);
    else if (out?.error.code === ContentErrorCode.FORBIDDEN)
      return refusal(room, asked);
    // No answer: the doubt stays.
    else return void env.schedule(() => !dead && void ask(room), LIMITS.passMs);
    if (again) void ask(room);
  }
  /** You are not in this room any more. Nothing of it is drawn or saved again, in this tab and in the others. `at`:
   *  when the refused read was asked, 0 when it is not known (the others then ask). */
  function lose(room: string, at: number) {
    if (dead || refused.has(room)) return;
    refused.set(room, moment());
    forget(room);
    void store.dropRoom(room);
    tabs?.postMessage({
      account: env.account,
      lost: room,
      asked: at,
    } satisfies Lost);
    env.denied(room);
  }
  if (tabs)
    tabs.onmessage = (event: MessageEvent<Lost>) => {
      const { account, lost, asked } = event.data ?? {};
      if (account === env.account && lost) refusal(lost, { at: asked ?? 0 });
    };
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
    const asked = moment();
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
      refusal(c.room, asked);
      return true;
    }
    authorized(c.room, asked);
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
      const asked = heard;
      const got = await readByIds(env.rpc, room, [...ids.keys()]);
      if (dead || !got) return false;
      spend(JSON.stringify(got.messages).length);
      read(room, got, asked);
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
  /** A pass in `ms`, or earlier when one is due earlier. A timer that a nearer one passed does nothing. */
  function next(ms: number) {
    if (dead) return;
    // Something changed during a pass: another one follows it.
    if (running) {
      again = Math.min(again ?? ms, ms);
      return;
    }
    if (timer && timer.ms <= ms) return;
    const mine = (timer = { ms });
    env.schedule(() => {
      if (dead || timer !== mine) return;
      timer = null;
      running = true;
      let wait: number | null = null;
      void pass()
        .then((ms) => (wait = ms))
        // A bug here is only "no window".
        .catch(() => (wait = LIMITS.maxBackoffMs))
        .finally(() => {
          running = false;
          const after = wait ?? again;
          again = null;
          if (after !== null) next(after);
        });
    }, ms);
  }
  /** Something changed in the lists. The Inbox's list or another room that just came is read soon: on a phone the tap
   *  comes right after it. Never before the wait that a failure asks for. */
  function wake() {
    if (dead) return;
    const { room, threads } = env.server(),
      came = `${room?.id ?? ""}/${threads.size > 0}`,
      fresh = came !== seen && (threads.size > 0 || !!room);
    seen = came;
    if (failures && timer) return;
    next(fresh ? LIMITS.soonMs : LIMITS.passMs);
  }

  /** The room session read these messages (a live message, an edit): the windows have them too. */
  function read(room: string, got: MessagesByIds, asked = heard) {
    authorized(room);
    const waiting = unseen.get(room);
    for (const id of [...got.messages.map((m) => m.id), ...got.missing])
      if ((waiting?.get(id) ?? Infinity) <= asked) waiting!.delete(id);
    for (const watch of watches)
      if (!watch.room || watch.room === room) watch.reads.push([room, got]);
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
    const { roomId } = snapshot;
    if (!roomId) return;
    const watch: Watch = { room: roomId, reads: [] };
    watches.add(watch);
    try {
      await compare(snapshot, roomId, watch);
    } finally {
      watches.delete(watch);
    }
  }
  async function compare(
    { thread, generation, room: before }: RootRoomSnapshot,
    roomId: string,
    watch: Watch,
  ) {
    if (!before) return;
    let cursor: string | undefined;
    const newest = windows.get(windowKey(roomId, thread))?.messages.at(-1)?.id;
    // A page that does not reach the window leaves a gap: it goes on, a few pages at most.
    for (let n = 0; n < 5; n++) {
      const asked = moment();
      const out = await env.rpc.call("messages.list", {
        room: roomId,
        thread,
        limit: LIMITS.page,
        ...(cursor ? { cursor } : {}),
      });
      if (dead) return;
      if (!out.ok) {
        if (out.error.code === ContentErrorCode.FORBIDDEN)
          refusal(roomId, asked);
        return;
      }
      authorized(roomId, asked);
      const now = env.open();
      if (now.generation !== generation || !now.room) return;
      const { items, acks, nextCursor, hasMore } = out.result;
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
      // No wait from here to the merge: what changed in the room during the reads is newer than them, and stays.
      const last = env.open();
      if (dead || last.generation !== generation || !last.room) return;
      const {
        missing: lacking,
        changed,
        acks: fresh,
      } = checkEvents(before, last.room, { thread, messages: items, acks });
      const missing = laterReads(lacking, watch, roomId).filter(
        (m) => m.thread === thread,
      );
      const still = new Set(
        last.room.messages.filter((m) => was.has(m)).map((m) => m.id),
      );
      const edits = [
        ...changed,
        ...(moved?.messages ?? []).filter((m) => still.has(m.id)),
      ].flatMap((m) => messageEvents(m).filter((event) => event.t !== "msg"));
      env.merge(roomId, [
        ...(missing.length
          ? [{ t: "older" as const, thread, messages: missing, more: hasMore }]
          : []),
        ...(fresh.length ? [{ t: "ackRows" as const, acks: fresh }] : []),
        ...edits,
        // Not there for you any more: it draws as a deleted one until the room is read again.
        ...(moved?.missing ?? [])
          .filter((id) => still.has(id))
          .map((id) => ({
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
      if (refused.has(row.room) || (rooms && !rooms.has(row.room)))
        void store.put([], [row.key]);
      else if (!windows.has(row.key)) {
        let window = row;
        for (const [room, got] of early.reads)
          if (room === row.room) window = takeRead(window, got);
        if (window === row) windows.set(row.key, row);
        else set(row.key, window);
      }
    watches.delete(early);
    ready = true;
    env.changed?.();
    next(0);
  });

  /** The saved messages of a thread that may go into its room now. */
  const usable = (room: Room, thread: string) => {
    if (dead || room.me !== env.account || thread.startsWith("pre:"))
      return null;
    const window = windows.get(windowKey(room.id, thread)),
      changed = unseen.get(room.id);
    return window &&
      !(changed && window.messages.some((m) => changed.has(m.id)))
      ? window
      : null;
  };
  return {
    /** The room as `fill` would give it, for a picture of the thread that is still to open: it counts as no opening. */
    look(room: Room, thread: string): Room {
      const window = usable(room, thread);
      return window ? fillRoom(room, window) : room;
    },
    /** The room with the saved messages of the thread that opens, before its first frame. */
    fill(room: Room, thread: string): Room {
      if (dead || room.me !== env.account || thread.startsWith("pre:"))
        return room;
      const window = usable(room, thread);
      const next = window ? fillRoom(room, window) : room;
      if (next !== room) {
        drawn = { room: room.id, thread };
        env.opened?.(room.id, thread, true);
      } else if (!room.full?.includes(thread)) {
        const have = new Set<number>();
        for (const m of room.messages) if (m.thread === thread) have.add(m.id);
        // The same thread again, with its window already in the room, is no miss.
        const drawn = window && window.messages.every((m) => have.has(m.id));
        if (!drawn && have.size < LIMITS.screen)
          env.opened?.(room.id, thread, false);
      }
      return next;
    },
    /** The saved messages of a thread whose room is not on this device (room-shell/savedThread.ts), to look at only.
     *  None of a room that refused you, and none while one of them changed and was not read again. */
    window(room: string, thread: string): ThreadWindow | null {
      if (dead || refused.has(room)) return null;
      const window = windows.get(windowKey(room, thread)),
        changed = unseen.get(room);
      return window && !window.messages.some((m) => changed?.has(m.id))
        ? window
        : null;
    },
    shown(snapshot: RootRoomSnapshot) {
      if (
        snapshot.roomId !== opening.room ||
        snapshot.generation !== opening.generation
      )
        opening = {
          room: snapshot.roomId,
          generation: snapshot.generation,
          ...moment(),
        };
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
      const ids = unseen.get(notice.book) ?? new Map<number, number>();
      heard++;
      for (const id of notice.ids) ids.set(id, heard);
      unseen.set(notice.book, ids);
      // Too many to read one by one: its windows are read again when a list wants them.
      if (ids.size > 200) forget(notice.book);
      wake();
    },
    read,
    /** The place in what this tab heard: taken before a read is asked, given back with its answer. */
    mark: () => heard,
    /** The server's log lost our place: every window may lack something. It still draws (it is checked then). */
    resync() {
      unseen.clear();
      for (const [key, window] of windows)
        windows.set(key, { ...window, at: -1 });
      wake();
    },
    keep(list: readonly string[]) {
      const mine = (rooms = new Set(list));
      // Out of the list: back in it later, it is a room of yours again.
      for (const room of refused.keys())
        if (!mine.has(room)) refused.delete(room);
      for (const room of new Set([...windows.values()].map((w) => w.room)))
        if (!mine.has(room)) forget(room);
    },
    /** The room session says it: it answers for its own opening. */
    lose: (room: string) => lose(room, 0),
    asking: moment,
    authorized,
    wake,
    stop() {
      dead = true;
      windows.clear();
      unseen.clear();
      flights.clear();
      tabs?.close();
      store.close();
    },
  };
}
export type ThreadPrefetch = ReturnType<typeof createThreadPrefetch>;
