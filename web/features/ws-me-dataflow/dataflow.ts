// The ws-me data flow (Gimenes's prototype, docs/content-rpc.md): the app keeps only its own socket (/realtime). It
// carries content-free room events ({t:"room", book, ids, kind, seq}) and, for the room you have open, its live
// events ({t:"live"}: typing, streaming, online, the call, threads, files…). The content comes over POST /api/rpc
// (room.get, messages.getMany) and the commands go there too (room.command). The open room has no /ws/:id socket: a
// connection that speaks HTTP stands in for it (createHttpRoomConnection).
// On per person from the server (/api/me flags, src/flags.ts). In development only, ?dataflow=wsme / ?dataflow=off
// overrides it (kept in localStorage).
import type { CommandOutcome, RoomCommand } from "../../../shared/commands";
import type { Room, RoomEvent } from "../../../shared/room";
import {
  ContentErrorCode,
  createContentRpcClient,
  type ContentRpcClient,
} from "../../../shared/contentRpc";
import type { RoomConnectionOptions } from "../../app/roomConnection";
import { reduceRoom } from "../../../shared/replica/reduce";
import {
  batchEvents,
  checkKept,
  readByIds,
  readRoomState,
  reduceState,
  resumeOf,
  type MessagesByIds,
  type Resume,
} from "../../../shared/replica/sync";
import { roomHasThread } from "../../../shared/call";
import type { RoomNotice } from "../home/connection";
import { errorCode, type ErrorCode } from "../../../shared/errorCodes";
import { isRoomEventValue, type RoomStateEvent } from "../../../shared/events";
import type { ReplicaStorage } from "../../../shared/replica/storage";

const KEY = "deco-dataflow";

/** The development override: ?dataflow=wsme → "on", ?dataflow=off → "off" (both kept), else what was kept, else
 *  null (the server decides). Always null outside development. */
export function dataflowOverride(
  href: string,
  storage: Pick<Storage, "getItem" | "setItem"> | null | undefined,
  development: boolean,
): "on" | "off" | null {
  if (!development) return null;
  const asked = new URL(href).searchParams.get("dataflow");
  const value = asked === "wsme" ? "on" : asked === "off" ? "off" : null;
  try {
    if (value) storage?.setItem(KEY, value);
    const kept = storage?.getItem(KEY);
    return kept === "on" || kept === "off" ? kept : value;
  } catch {
    return value;
  }
}
/** The server's answer, kept so the first room opened after a reload (before /api/me) takes the same path. Nothing
 *  kept (a first visit, a private window, cleared storage) is on: the server's default (src/flags.ts). It used to be
 *  off, so the first room of each such load opened the deprecated /ws/:id. */
const SERVER_KEY = "deco-dataflow-server";
export function rememberDataflow(
  storage: Pick<Storage, "setItem"> | null | undefined,
  on: boolean,
) {
  try {
    storage?.setItem(SERVER_KEY, on ? "1" : "0");
  } catch {
    /* Disabled storage: the next reload waits for /api/me. */
  }
}
export function rememberedDataflow(
  storage: Pick<Storage, "getItem"> | null | undefined,
) {
  try {
    return storage?.getItem(SERVER_KEY) !== "0";
  } catch {
    return true;
  }
}

type CallEvent = Extract<RoomEvent, { t: "call" }>;
/** `transport`: the request did not get an answer from the Worker (the content client's reason: "network",
 *  "http 502", "no answer"); `error` is then "offline", as before. */
type CommandAnswer =
  | { ok: true; events: RoomEvent[] }
  | { ok: false; error: string; transport?: string; code?: ErrorCode };
export type DataflowApi = {
  byIds(roomId: string, ids: readonly number[]): Promise<MessagesByIds | null>;
  /** room.get: the room's state event, or null (it failed). "refused": the server looked at the room and you are not
   *  in it, or there is no such room (it does not say which). */
  room(
    roomId: string,
    thread: string,
    resume?: Resume,
  ): Promise<RoomStateEvent | "refused" | null>;
  /** room.command: `error: "offline"` with `transport` (or null) = no answer. */
  command(roomId: string, command: RoomCommand): Promise<CommandAnswer | null>;
  /** room.here (best effort). peek: only a look from the Home (not online, reads nothing); with reads, the look reads
   *  its thread (the Inbox's open thread). visible false: the tab is hidden or unfocused, so the room reads nothing. */
  here(
    roomId: string,
    thread: string,
    here: boolean,
    peek?: boolean,
    reads?: boolean,
    visible?: boolean,
  ): Promise<void>;
  /** call.get: the room's `call` event; null = it failed. "gone": you are not a member (any more). */
  call(roomId: string): Promise<CallEvent | "gone" | null>;
  /** events.since: null = it failed. */
  since(
    seq: number,
  ): Promise<{ events: RoomNotice[]; seq: number; reset: boolean } | null>;
};
/** The data flow's calls over the content API (shared/contentRpc.ts). */
export function createDataflowApi(client: ContentRpcClient): DataflowApi {
  return {
    byIds: (roomId, ids) => readByIds(client, roomId, ids),
    // As the socket does (isRoomEvent): the event is checked, then passed on as sent (extra keys stay).
    async room(roomId, thread, resume) {
      let refused = false;
      const state = await readRoomState(
        {
          ...client,
          async call(method, params) {
            const out = await client.call(method, params);
            // Only the method's own codes. An HTTP 403 or 404 closes the whole API (src/index.ts, src/api.ts), not a
            // room.
            refused =
              !out.ok &&
              (out.error.code === ContentErrorCode.FORBIDDEN ||
                out.error.code === ContentErrorCode.NOT_FOUND);
            return out;
          },
        },
        roomId,
        thread,
        resume,
      );
      return refused ? "refused" : state;
    },
    async command(roomId, command) {
      const out = await client.call("room.command", { room: roomId, command });
      if (out.ok)
        return { ok: true, events: out.result.events.filter(isRoomEventValue) };
      // Our own errors (not a member, refused, invalid) are an answer; a transport error is "offline", with its
      // reason for the send metrics (composer/sendMetrics.ts).
      return out.error.code === -32603
        ? { ok: false, error: "offline", transport: out.error.message }
        : {
            ok: false,
            error: out.error.message,
            ...(errorCode(out.error) ? { code: errorCode(out.error) } : {}),
          };
    },
    async here(roomId, thread, here, peek, reads, visible) {
      await client.call("room.here", {
        room: roomId,
        thread,
        here,
        ...(peek ? { peek: true } : {}),
        ...(peek && reads ? { reads: true } : {}),
        ...(visible === false ? { visible: false } : {}),
      });
    },
    async call(roomId) {
      const out = await client.call("call.get", { room: roomId });
      if (!out.ok)
        return out.error.code === ContentErrorCode.FORBIDDEN ? "gone" : null;
      return isRoomEventValue(out.result) && out.result.t === "call"
        ? out.result
        : null;
    },
    async since(seq) {
      const out = await client.call("events.since", { seq });
      if (!out.ok) return null;
      return {
        seq: out.result.seq,
        reset: out.result.reset,
        events: out.result.events.flatMap((e) =>
          e.kind === "state" || e.ids.length
            ? [
                {
                  book: e.book,
                  ids: e.ids,
                  change: e.kind,
                  ...(e.what ? { what: e.what } : {}),
                  ...(e.seq !== undefined ? { seq: e.seq } : {}),
                },
              ]
            : [],
        ),
      };
    },
  };
}

type SeqStorage = Pick<Storage, "getItem" | "setItem"> | null | undefined;
const seqKey = (account: string) => `deco-realtime-seq:${account}`;
/** The notices of a closed room wait this long for the rest of their burst. */
const PREFETCH_WAIT_MS = 100;
/** After a gap that the log does not have, how many saved rooms are read again. */
const RESYNC_ROOMS = 5;
/** How many closed rooms are read at the same time: a catch-up at the app's start can have news of each room. */
const PREFETCH_ROOMS = 4;
/** A closed room's read that has no answer after this long gives its place to the next one, and saves nothing. */
const STEP_MS = 15_000;
/** The server takes the thread that a room read asks for as the one on screen, so it leaves it out of `unread`. No
 *  thread has this id: nobody sees a room that is read in the background. */
const NO_THREAD = "-";
type RoomListener = {
  notice(notice: RoomNotice): void;
  live(event: RoomEvent): void;
  resync(): void;
};
type RoomWatcher = Pick<RoomListener, "live" | "resync">;

/** One tab's /realtime room events. The open room's connection listens; a saved room that is not open is updated in
 *  IndexedDB (background prefetch). seq: the newest event applied, kept per account, for /realtime?since= after a
 *  reload; an event at or below it is a repeat and is dropped. */
export function createDataflowHub(options: {
  api: DataflowApi;
  cache?: ReplicaStorage;
  account(): string | null;
  followingProjected?(book: string): void;
  storage?: SeqStorage;
  /** Your rooms with unread messages, the newest first, once the account is known. */
  unreadRooms?(): Promise<string[]>;
}) {
  const listeners = new Map<string, Set<RoomListener>>();
  // Who follows a room's live events without having it open (the app's call): a room's notices still go to the
  // background prefetch.
  const watchers = new Map<string, Set<RoomWatcher>>();
  let seq: number | null = null,
    seqAccount: string | null = null;
  const loadSeq = () => {
    const account = options.account();
    if (account === seqAccount) return;
    seqAccount = account;
    seq = null;
    try {
      const kept = account ? options.storage?.getItem(seqKey(account)) : null;
      if (kept && /^\d+$/.test(kept)) seq = Number(kept);
    } catch {
      /* No storage: the next socket opens without since and learns the seq. */
    }
  };
  const saveSeq = (next: number) => {
    seq = next;
    try {
      if (seqAccount)
        options.storage?.setItem(seqKey(seqAccount), String(next));
    } catch {
      /* Kept in memory only. */
    }
  };
  // The ids that came for each closed room and are not read yet: a burst (and a catch-up of the log) is one read.
  const waiting = new Map<string, Set<number>>();
  // One prefetch per room at a time; what arrives meanwhile waits for it (in order).
  const chains = new Map<string, Promise<void>>();
  // The threads that a room was read for, so one that the room does not send asks one time.
  const asked = new Set<string>();
  // How many times each room opened: a read that started before an open does not write over what the open saved.
  const opens = new Map<string, number>();
  let closed = false,
    free = PREFETCH_ROOMS;
  const turns: (() => void)[] = [];
  /** One step of a closed room: after the room's step before it, and at most PREFETCH_ROOMS at a time. */
  function chain(
    book: string,
    step: (alive: () => boolean) => Promise<void>,
    wait = 0,
  ) {
    const next = (chains.get(book) ?? Promise.resolve())
      .then(async () => {
        if (wait) await new Promise((done) => setTimeout(done, wait));
        if (free) free--;
        else await new Promise<void>((turn) => turns.push(turn));
        let alive = true,
          timer: ReturnType<typeof setTimeout> | undefined;
        try {
          await Promise.race([
            step(() => alive),
            new Promise<void>((done) => (timer = setTimeout(done, STEP_MS))),
          ]);
        } finally {
          alive = false;
          clearTimeout(timer);
          const turn = turns.shift();
          if (turn) turn();
          else free++;
        }
      })
      .catch(() => {});
    chains.set(book, next);
    void next.then(() => {
      if (chains.get(book) === next) chains.delete(book);
    });
    return next;
  }
  const isOpen = (book: string) => !!listeners.get(book)?.size;
  /** Asks if what a read brings can still be saved: the room did not open since now (its session owns the saved copy,
   *  and has newer state), the account is the same and signed in, and the step still has its place. */
  function lease(account: string, book: string, alive: () => boolean) {
    const before = opens.get(book);
    return () =>
      alive() &&
      !closed &&
      options.account() === account &&
      !isOpen(book) &&
      opens.get(book) === before;
  }
  /** The saved room reads what changed since it was saved, as it does when it opens (resumed from its change log).
   *  False: it did not. */
  async function refresh(saved: Room, mine: () => boolean) {
    const state = await options.api.room(saved.id, NO_THREAD, resumeOf(saved));
    if (!state || state === "refused" || !mine()) return false;
    // Main keeps what it has, read or not: the room opens on it.
    let room = reduceState(saved, state, saved.id, "main");
    if (!room) return false;
    // As the open room does (root-room/session.ts verifyKept). A read that failed: the room's next state asks again.
    const read = room.kept && (await options.api.byIds(room.id, room.kept));
    if (!mine()) return false;
    if (read)
      room = checkKept(
        reduceRoom(room, { t: "ackRows", acks: read.acks }, room.id)!,
        room,
        read,
      );
    options.cache!.save(saved.me, room);
    return true;
  }
  async function prefetch(
    book: string,
    ids: number[],
    alive: () => boolean,
  ): Promise<void> {
    const account = options.account();
    if (!account || !options.cache) return;
    const mine = lease(account, book, alive);
    const saved = await options.cache.load(account, book);
    // Only rooms already saved: a room never opened here is read whole when it opens.
    if (!saved || !mine()) return;
    const read = await options.api.byIds(book, ids);
    if (!read || closed || !alive() || isOpen(book)) return;
    // It opened and closed during the read: the copy is another one now.
    if (!mine()) return prefetch(book, ids, alive);
    let room: Room | null = saved;
    for (const event of batchEvents(read))
      room = room && reduceRoom(room, event, book);
    if (!room) return;
    options.cache.save(account, room);
    // A message of a thread that this copy does not have: a notice says that messages came, not that a thread did.
    const have = room,
      unknown = read.messages
        .filter((message) => !roomHasThread(have, message.thread))
        .map((message) => `${book}/${message.thread}`)
        .filter((key) => !asked.has(key));
    if (unknown.length && (await refresh(room, mine)))
      for (const key of unknown) asked.add(key);
  }
  /** The log lost what this device missed: the saved rooms with unread messages read it, the newest first, one at a
   *  time and at most RESYNC_ROOMS. The others do it when they open. */
  async function resyncSaved() {
    const rooms = (await options.unreadRooms?.()) ?? [];
    let left = RESYNC_ROOMS;
    for (const book of rooms) {
      if (!left || closed) return;
      await chain(book, async (alive) => {
        const account = options.account();
        if (!account || !options.cache || isOpen(book)) return;
        const mine = lease(account, book, alive);
        const saved = await options.cache.load(account, book);
        if (!saved || !mine()) return;
        left--;
        await refresh(saved, mine);
      });
    }
  }
  const hub = {
    /** The seq for the next /realtime?since=, or null (none known: the socket opens without since). */
    seq: () => (loadSeq(), seq),
    receive(notice: RoomNotice) {
      loadSeq();
      if (notice.seq !== undefined) {
        // A repeat (a catch-up that overlaps what came live, events.since after the socket): already applied.
        if (seq !== null && notice.seq <= seq) return;
        saveSeq(notice.seq);
      }
      if (
        notice.change === "state" &&
        notice.what === "threadFollowProjected"
      ) {
        options.followingProjected?.(notice.book);
        return;
      }
      const open = listeners.get(notice.book);
      if (open?.size) {
        for (const listener of open) listener.notice(notice);
        return;
      }
      if (notice.change === "state") return;
      const more = waiting.get(notice.book);
      if (more) {
        for (const id of notice.ids) more.add(id);
        return;
      }
      waiting.set(notice.book, new Set(notice.ids));
      void chain(
        notice.book,
        async (alive) => {
          const ids = [...(waiting.get(notice.book) ?? [])];
          waiting.delete(notice.book);
          await prefetch(notice.book, ids, alive);
        },
        PREFETCH_WAIT_MS,
      );
    },
    /** A room event for the room open over HTTP (room.here). */
    live(book: string, event: unknown) {
      if (!isRoomEventValue(event)) return;
      for (const listener of listeners.get(book) ?? []) listener.live(event);
      for (const watcher of watchers.get(book) ?? []) watcher.live(event);
    },
    /** The socket opened without since: where the log is now. A seq we already had is kept. */
    position(next: number) {
      loadSeq();
      if (seq === null || next < seq) saveSeq(next);
    },
    /** The log no longer had our gap: open rooms read again, then the saved rooms with unread messages. */
    resync(next: number) {
      loadSeq();
      saveSeq(next);
      for (const set of listeners.values())
        for (const listener of set) listener.resync();
      for (const set of watchers.values())
        for (const watcher of set) watcher.resync();
      void resyncSaved();
    },
    /** The HTTP fallback (the app came back to the screen): what /realtime may have missed, by events.since. */
    async catchUp() {
      const from = hub.seq();
      if (from === null) return;
      const out = await options.api.since(from);
      if (!out) return;
      if (out.reset) return hub.resync(out.seq);
      for (const notice of out.events) hub.receive(notice);
    },
    listen(roomId: string, listener: RoomListener) {
      const set = listeners.get(roomId) ?? new Set();
      set.add(listener);
      listeners.set(roomId, set);
      opens.set(roomId, (opens.get(roomId) ?? 0) + 1);
      return () => {
        set.delete(listener);
        if (!set.size) listeners.delete(roomId);
      };
    },
    /** A room's live events (and resyncs) for someone who does not show the room: the room is not "open" for it. */
    watch(roomId: string, watcher: RoomWatcher) {
      const set = watchers.get(roomId) ?? new Set();
      set.add(watcher);
      watchers.set(roomId, set);
      return () => {
        set.delete(watcher);
        if (!set.size) watchers.delete(roomId);
      };
    },
    /** The session ended: a read that is still running saves nothing. Call it before the saved rooms are cleared. */
    close() {
      closed = true;
    },
    /** Waits for the room prefetches still running (tests). */
    settled: () => Promise.all([...chains.values()]).then(() => {}),
  };
  return hub;
}
export type DataflowHub = ReturnType<typeof createDataflowHub>;

/** room.here's heartbeat: the room counts this tab as here for 75 s. */
const HERE_EVERY_MS = 30_000;
/** A room.here waits for the one before it, but not longer than this: a request that hangs must not stop the next. */
const HERE_WAIT_MS = 10_000;

/** The open room without its socket: the same surface as createRoomConnection. It reads the room (room.get, resumed
 *  from the room the session has), then applies, in order and only after that read, each /realtime event for this
 *  room: messages read by id, live events as they are, a lasting change by reading the room again. Commands go by
 *  room.command; room.here every 30 s keeps the tab "here" (online, reads, live events). */
export function createHttpRoomConnection(
  options: RoomConnectionOptions & {
    hub: DataflowHub;
    api: DataflowApi;
    /** Only a look (a room opened from the Home's list, as /ws/:id?peek=1 was): room.here with peek, so the room sends its
     *  live events and does not count you online or read for you; thread.open is not sent. */
    peek?: boolean;
    /** With peek: the look reads its thread, as a tab that shows it (the Inbox's open thread, room.here reads). */
    reads?: boolean;
    /** The page is seen (tab visible, window focused). Not seen: room.here says visible false, so the room keeps you
     *  online and reads nothing; when it is seen again room.here goes at once and the room reads then. */
    seen?: () => boolean;
    listenSeen?: (callback: () => void) => () => void;
    /** The page is on screen, also when the room may not read yet (`seen` is false until /api/me answers). What was on
     *  screen then is read as soon as `seen` allows it, or when you leave the room before that. */
    onScreen?: () => boolean;
    /** Your account, for a refused read: true = it lists this room (it is read again), false = it does not, null = not
     *  known yet. Only false ends the room; else the room is asked again. */
    listed?: (roomId: string) => boolean | null;
  },
) {
  const schedule = options.schedule ?? setTimeout;
  const cancel = options.cancel ?? clearTimeout;
  type Timer = ReturnType<typeof setTimeout> | number;
  let disposed = false,
    started = false,
    roomId = "",
    thread = "main",
    retry: Timer | undefined,
    heartbeat: Timer | undefined,
    reread: Timer | undefined,
    tries = 0,
    live = false,
    stop = () => {};
  // The kinds of the live events not yet followed by their logged state event: that state change is applied already.
  const pendingLive = new Set<string>();
  // Everything that reaches the session goes through this chain: a read that started later lands later, so an
  // older read never overwrites a newer one, and nothing lands before the room's first read.
  let chain: Promise<void> = Promise.resolve();
  let fileIndexRequest: Promise<CommandOutcome> | undefined;
  const enqueue = (step: () => Promise<void> | void) => {
    chain = chain.then(step).catch(() => {});
  };
  function where() {
    // The session's url() says which room, thread and resume (the room it has) this connection is for.
    const url = new URL(options.url(""));
    const q = (name: string) => url.searchParams.get(name);
    roomId = decodeURIComponent(url.pathname.split("/").at(-1) ?? "");
    thread = q("t") || "main";
    const since = Number(q("since")),
      at = Number(q("at")),
      rev = Number(q("rev"));
    return since && at && q("rev") !== null && Number.isFinite(rev)
      ? { since, at, rev, ...(q("eh") ? { eh: q("eh")! } : {}) }
      : undefined;
  }
  function read() {
    if (disposed) return;
    retry = undefined;
    const resume = where();
    enqueue(async () => {
      const state = await options.api.room(roomId, thread, resume);
      if (disposed) return;
      if (state === "refused" && options.listed?.(roomId) === false) {
        connection.dispose();
        // The room was here (on screen, or its saved copy): you left it. Else you never had it.
        return live || resume ? options.onRemoved() : options.onUnavailable();
      }
      if (!state || state === "refused") return void connection.resync();
      tries = 0;
      live = true;
      options.onEvent(state);
    });
  }
  // What the room hears about this tab goes in the order that it was said: a "nobody looks" that lands after "seen"
  // would stop the reads, and a thread.open that lands before the first room.here would read the room.
  let telling: Promise<void> | null = null;
  function inTurn<T>(tell: () => Promise<T>): Promise<T> {
    const before = telling;
    const run = before ? turnAfter(before).then(tell) : tell();
    const done: Promise<void> = run
      .then(
        () => {},
        () => {},
      )
      .then(() => {
        if (telling === done) telling = null;
      });
    telling = done;
    return run;
  }
  const turnAfter = (before: Promise<void>) =>
    new Promise<void>((resolve) => {
      const late = schedule(resolve, HERE_WAIT_MS);
      void before.then(() => {
        cancel(late);
        resolve();
      });
    });
  /** The threads that were on screen while the room could not read yet. */
  const owed = new Set<string>();
  const onScreen = () => options.onScreen?.() ?? false;
  function tellHere(shown: string, on: boolean, visible: boolean) {
    void inTurn(() =>
      options.api.here(roomId, shown, on, options.peek, options.reads, visible),
    ).catch(() => {});
  }
  /** Read what was on screen. The thread on screen now goes last: the room keeps it as this tab's thread. */
  function readOwed() {
    for (const shown of owed) if (shown !== thread) tellHere(shown, true, true);
    owed.clear();
  }
  function here(on: boolean) {
    if (!roomId) return;
    const visible = options.seen?.() ?? true;
    if (on && visible) readOwed();
    else if (on && onScreen()) owed.add(thread);
    tellHere(thread, on, visible);
  }
  /** You leave the room. One that you saw and that could not read yet reads first, as an open does. */
  function leave() {
    if (roomId && owed.size && onScreen()) {
      readOwed();
      tellHere(thread, true, true);
    }
    here(false);
  }
  function beat() {
    if (disposed) return;
    here(true);
    heartbeat = schedule(beat, HERE_EVERY_MS);
  }
  async function dispatch(command: RoomCommand): Promise<CommandOutcome> {
    // The thread on screen: room.here's heartbeat carries it from now on (thread.open marks it read now).
    if (command.t === "thread.open") {
      thread = command.thread;
      // A look reads nothing, so no thread.open: a look that reads its thread (the Home's list) says where it
      // is now (room.here reads it); one that does not waits for the next heartbeat.
      if (options.peek) {
        if (options.reads) here(true);
        return { ok: true };
      }
      if (!(options.seen?.() ?? true) && onScreen()) owed.add(thread);
    }
    const send = () => options.api.command(roomId, command);
    const out = await (command.t === "thread.open" ? inTurn(send) : send());
    if (!out) return { ok: false, error: "offline" };
    if (!out.ok) return out;
    // What the socket would have sent to this tab alone (files, doc, history, a repeated send).
    for (const event of out.events)
      enqueue(() => {
        if (!disposed) options.onEvent(event);
      });
    return { ok: true };
  }
  const connection = {
    start() {
      if (started || disposed) return;
      started = true;
      read();
      stop = options.hub.listen(roomId, {
        notice(notice) {
          if (notice.change === "state") {
            // A lasting change that is not a message. Its live event came just before (the Book queues it before
            // the logged one): it is applied, so no read. Else (a replay after the tab was away) read the room
            // again (resumed: only what changed), once for a burst.
            if (notice.what && pendingLive.delete(notice.what)) return;
            if (reread === undefined)
              reread = schedule(() => {
                reread = undefined;
                read();
              }, 500);
            return;
          }
          enqueue(async () => {
            const got = await options.api.byIds(roomId, notice.ids);
            if (disposed || !live) return;
            if (!got) return void connection.resync();
            for (const event of batchEvents(got)) options.onEvent(event);
          });
        },
        live(event) {
          pendingLive.add(event.t);
          enqueue(() => {
            if (!disposed && live) options.onEvent(event);
          });
        },
        resync: () => {
          pendingLive.clear();
          read();
        },
      });
      beat();
      // Seen again (or not any more): say so at once, so the room reads what is on screen now, not 30 s later.
      const unseen = options.listenSeen?.(() => {
        if (!disposed) here(true);
      });
      if (unseen) {
        const listening = stop;
        stop = () => {
          listening();
          unseen();
        };
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      stop();
      for (const timer of [retry, heartbeat, reread])
        if (timer !== undefined) cancel(timer);
      if (started) leave();
    },
    /** The existing bridge: true = sent (over HTTP, its answer comes later). */
    send(command: RoomCommand) {
      if (disposed || !started) return false;
      void connection.request(command);
      return true;
    },
    request(command: RoomCommand): Promise<CommandOutcome> {
      if (disposed || !started)
        return Promise.resolve({ ok: false, error: "offline" });
      if (command.t !== "files.get") return dispatch(command);
      if (!fileIndexRequest) {
        fileIndexRequest = dispatch(command);
        // Share a list request among synchronous consumers. A later retry can send before it finishes.
        queueMicrotask(() => {
          fileIndexRequest = undefined;
        });
      }
      return fileIndexRequest;
    },
    /** Read the room again (a failed read, a catch-up gap), with backoff. */
    resync() {
      if (disposed || retry !== undefined) return;
      retry = schedule(read, Math.min(30_000, 1000 * 2 ** tries++));
    },
  };
  // The room is known before start: listen() needs it.
  where();
  return connection;
}

type RoomLink = {
  start(): void;
  dispose(): void;
  send(command: RoomCommand): boolean;
  request(command: RoomCommand, timeout?: number): Promise<CommandOutcome>;
  resync(): void;
};
/** The open room's connection, with its path (the data flow, or the deprecated /ws/:id when it is off) chosen when it
 *  starts, not when the room opens: after a reload the start waits a moment for the account (/api/me). When the
 *  server's answer comes and says otherwise, `follow` moves the room to the other path at once (the room it has
 *  stays; the new path resumes from it). Before, the room kept its first path until another room opened. */
export function createSwitchingRoomConnection(
  options: RoomConnectionOptions,
  choose: {
    /** The data flow is on now (what /api/me said, or what was kept). */
    on(): boolean;
    make(on: boolean, options: RoomConnectionOptions): RoomLink;
  },
) {
  let inner: RoomLink | null = null,
    path: boolean | null = null,
    disposed = false;
  const open = (on: boolean) => {
    path = on;
    inner = choose.make(on, options);
    inner.start();
  };
  return {
    start() {
      if (!disposed && !inner) open(choose.on());
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      inner?.dispose();
    },
    send: (command: RoomCommand) => inner?.send(command) ?? false,
    request: (
      command: RoomCommand,
      timeout?: number,
    ): Promise<CommandOutcome> =>
      inner
        ? inner.request(command, timeout)
        : Promise.resolve({ ok: false, error: "offline" }),
    resync: () => inner?.resync(),
    /** The data flow is on or off now: a started room on the other path moves. */
    follow(on: boolean) {
      if (disposed || !inner || path === on) return;
      inner.dispose();
      open(on);
    },
    /** The path this room uses: true = the data flow, null = not started. */
    path: () => path,
  };
}

/** How often the app's call reads its call again (call.get), in case a live `call` event was lost. */
const CALL_READ_MS = 30_000;
/** The app's call without its own socket (/ws/:id?call=1, deprecated): the call's commands go by room.command, in the
 *  order sent; the room's word on the call comes live over /realtime (the Book sends the `call` event to the people in
 *  the call wherever they are in the app), and call.get reads it again every 30 s and after a gap. */
export function createHttpCallChannel(options: {
  room: string;
  hub: DataflowHub;
  api: DataflowApi;
  onEvent(event: RoomEvent): void;
  /** Not a member of the room any more. */
  onRemoved(): void;
  /** Read again only while this is true (I am in the call): a read sent before my join would say I am not in it. */
  reading?: () => boolean;
  schedule?: (fn: () => void, ms: number) => unknown;
  cancel?: (timer: unknown) => void;
  /** The page goes away (pagehide). */
  listenHide?: (fn: () => void) => () => void;
  /** Leave the call now, in a request that outlives the page. */
  leaveNow?: () => void;
}) {
  const listenHide =
    options.listenHide ??
    ((fn: () => void) => {
      if (typeof addEventListener !== "function") return () => {};
      addEventListener("pagehide", fn);
      return () => removeEventListener("pagehide", fn);
    });
  // The call's socket closed with the page, and the room took me out of the call at once (Book.webSocketClose). Over
  // HTTP the page says so on its way out; else the room takes me out when my beats stop (CALL_STALE_MS).
  const leaveNow =
    options.leaveNow ??
    (() => {
      // keepalive: the request outlives the page. The same typed client as the app's (shared/contentRpc.ts).
      const send = globalThis.fetch.bind(globalThis);
      void createContentRpcClient((input, init) =>
        send(input, { ...init, keepalive: true }),
      ).call("room.command", {
        room: options.room,
        command: { t: "call.leave" },
      });
    });
  let unhide = () => {};
  const schedule = options.schedule ?? setTimeout;
  const cancel =
    options.cancel ??
    ((timer: unknown) => clearTimeout(timer as ReturnType<typeof setTimeout>));
  let disposed = false,
    started = false,
    timer: unknown,
    // Each live `call` event counts: a read that was in flight while one came is older than it, and is dropped.
    heard = 0,
    stop = () => {};
  let chain: Promise<unknown> = Promise.resolve();
  async function read() {
    if (disposed || !(options.reading?.() ?? true)) return;
    const before = heard;
    const out = await options.api.call(options.room);
    if (disposed) return;
    if (out === "gone") return options.onRemoved();
    if (out && heard === before) options.onEvent(out);
  }
  function loop() {
    timer = schedule(() => {
      void read().finally(() => {
        if (!disposed) loop();
      });
    }, CALL_READ_MS);
  }
  return {
    start() {
      if (started || disposed) return;
      started = true;
      stop = options.hub.watch(options.room, {
        live(event) {
          if (disposed || event.t !== "call") return;
          heard++;
          options.onEvent(event);
        },
        resync: () => void read(),
      });
      unhide = listenHide(() => {
        if (!disposed) leaveNow();
      });
      loop();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      stop();
      unhide();
      if (timer !== undefined) cancel(timer);
    },
    /** The call's commands (call.beat, call.mute, call.leave…): true = sent (over HTTP, one after the other). */
    send(command: RoomCommand) {
      if (disposed || !started) return false;
      chain = chain
        .then(() => options.api.command(options.room, command))
        .catch(() => {});
      return true;
    },
  };
}
