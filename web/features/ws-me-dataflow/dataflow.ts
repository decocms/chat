// The ws-me data flow (Gimenes's prototype, docs/content-rpc.md): the app keeps only its own socket (/realtime). It
// carries content-free room events ({t:"room", book, ids, kind, seq}) and, for the room you have open, its live
// events ({t:"live"}: typing, streaming, online, the call, threads, files…). The content comes over POST /api/rpc
// (room.get, messages.getMany) and the commands go there too (room.command). The open room has no /ws/:id socket: a
// connection that speaks HTTP stands in for it (createHttpRoomConnection).
// On per person from the server (/api/me flags, src/flags.ts). In development only, ?dataflow=wsme / ?dataflow=off
// overrides it (kept in localStorage).
import type { CommandOutcome, RoomCommand } from "../../../shared/commands";
import type { Message, Room, RoomEvent } from "../../../shared/room";
import type { Ack } from "../../../shared/room";
import type { ContentRpcClient } from "../../../shared/contentRpc";
import type { RoomConnectionOptions } from "../../app/roomConnection";
import { reduceRoom } from "../../app/roomStore";
import type { RoomNotice } from "../home/connection";
import { isRoomEventValue, type RoomStateEvent } from "../../../shared/events";
import type { RoomCache } from "../room-cache/store";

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
/** The server's answer, kept so the first room opened after a reload (before /api/me) takes the same path. */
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
    return storage?.getItem(SERVER_KEY) === "1";
  } catch {
    return false;
  }
}

export type MessagesByIds = {
  messages: Message[];
  acks: Ack[];
  missing: number[];
};
/** Messages by id over the content API: one HTTP batch of messages.getMany calls (100 ids each). null = it failed. */
export async function readByIds(
  client: ContentRpcClient,
  roomId: string,
  ids: readonly number[],
): Promise<MessagesByIds | null> {
  const want = [...new Set(ids)];
  if (!want.length) return { messages: [], acks: [], missing: [] };
  const calls = [];
  for (let i = 0; i < want.length; i += 100)
    calls.push({
      method: "messages.getMany" as const,
      params: { room: roomId, ids: want.slice(i, i + 100) },
    });
  const out: MessagesByIds = { messages: [], acks: [], missing: [] };
  for (const outcome of await client.batch(calls)) {
    if (!outcome.ok) return null;
    out.messages.push(...outcome.result.items);
    out.acks.push(...outcome.result.acks);
    out.missing.push(...outcome.result.missing);
  }
  return out;
}

/** The room events that bring a message read over HTTP into a room (roomStore.reduceRoom). The read is the message
 *  as it is now, whatever the notice said: a `msg` (added when the room does not have it) and then every field a
 *  change can touch (text, deleted, reactions, thread, choices, card). So notices that land out of order (a delete
 *  before its new) still end on the newest message. */
export function messageEvents(m: Message): RoomEvent[] {
  return [
    { t: "msg", m },
    m.deleted
      ? { t: "msgEdit", id: m.id, text: "", deleted: m.deleted }
      : {
          t: "msgEdit",
          id: m.id,
          text: m.text,
          ...(m.edited ? { edited: m.edited } : {}),
        },
    { t: "reactions", id: m.id, reactions: m.reactions ?? {} },
    { t: "moved", id: m.id, thread: m.thread },
    ...(m.choices
      ? [{ t: "closed" as const, id: m.id, choices: m.choices }]
      : []),
    ...(m.card ? [{ t: "msgCard" as const, id: m.id, card: m.card }] : []),
  ];
}
/** A batch read as room events: the acks first (as the socket's ackRows), then each message's events. */
export function batchEvents(read: MessagesByIds): RoomEvent[] {
  return [
    ...(read.acks.length ? [{ t: "ackRows" as const, acks: read.acks }] : []),
    ...read.messages.flatMap(messageEvents),
  ];
}

export type Resume = { since: number; at: number; eh?: string; rev: number };
export type CommandAnswer =
  { ok: true; events: RoomEvent[] } | { ok: false; error: string };
export type DataflowApi = {
  byIds(roomId: string, ids: readonly number[]): Promise<MessagesByIds | null>;
  /** room.get: the room's state event, or null (it failed). */
  room(
    roomId: string,
    thread: string,
    resume?: Resume,
  ): Promise<RoomStateEvent | null>;
  /** room.command: null = no answer (offline). */
  command(roomId: string, command: RoomCommand): Promise<CommandAnswer | null>;
  /** room.here (best effort). */
  here(roomId: string, thread: string, here: boolean): Promise<void>;
  /** events.since: null = it failed. */
  since(
    seq: number,
  ): Promise<{ events: RoomNotice[]; seq: number; reset: boolean } | null>;
};
/** The data flow's calls over the content API (shared/contentRpc.ts). */
export function createDataflowApi(client: ContentRpcClient): DataflowApi {
  return {
    byIds: (roomId, ids) => readByIds(client, roomId, ids),
    async room(roomId, thread, resume) {
      const out = await client.call("room.get", {
        room: roomId,
        thread,
        ...(resume ? { resume } : {}),
      });
      // As the socket does (isRoomEvent): the event is checked, then passed on as sent (extra keys stay).
      return out.ok && isRoomEventValue(out.result) && out.result.t === "state"
        ? out.result
        : null;
    },
    async command(roomId, command) {
      const out = await client.call("room.command", { room: roomId, command });
      if (out.ok)
        return { ok: true, events: out.result.events.filter(isRoomEventValue) };
      // Our own errors (not a member, refused, invalid) are an answer; a transport error is "offline".
      return out.error.code === -32603
        ? null
        : { ok: false, error: out.error.message };
    },
    async here(roomId, thread, here) {
      await client.call("room.here", { room: roomId, thread, here });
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
type RoomListener = {
  notice(notice: RoomNotice): void;
  live(event: RoomEvent): void;
  resync(): void;
};

/** One tab's /realtime room events. The open room's connection listens; a saved room that is not open is updated in
 *  IndexedDB (background prefetch). seq: the newest event applied, kept per account, for /realtime?since= after a
 *  reload; an event at or below it is a repeat and is dropped. */
export function createDataflowHub(options: {
  api: DataflowApi;
  cache?: RoomCache;
  account(): string | null;
  storage?: SeqStorage;
}) {
  const listeners = new Map<string, Set<RoomListener>>();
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
  // One prefetch per room at a time; what arrives meanwhile waits for it (in order).
  const chains = new Map<string, Promise<void>>();
  async function prefetch(notice: RoomNotice) {
    const account = options.account();
    if (!account || !options.cache || notice.change === "state") return;
    const saved = await options.cache.load(account, notice.book);
    // Only rooms already saved: a room never opened here is read whole when it opens.
    if (!saved) return;
    const read = await options.api.byIds(notice.book, notice.ids);
    // The room opened meanwhile: its session owns the saved copy now, and has newer state than this one.
    if (!read || listeners.get(notice.book)?.size) return;
    let room: Room | null = saved;
    for (const event of batchEvents(read))
      room = room && reduceRoom(room, event, notice.book);
    if (room) options.cache.save(account, room);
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
      const open = listeners.get(notice.book);
      if (open?.size) {
        for (const listener of open) listener.notice(notice);
        return;
      }
      const prior = chains.get(notice.book) ?? Promise.resolve();
      const next = prior.then(() => prefetch(notice)).catch(() => {});
      chains.set(notice.book, next);
      void next.then(() => {
        if (chains.get(notice.book) === next) chains.delete(notice.book);
      });
    },
    /** A room event for the room open over HTTP (room.here). */
    live(book: string, event: unknown) {
      if (!isRoomEventValue(event)) return;
      for (const listener of listeners.get(book) ?? []) listener.live(event);
    },
    /** The socket opened without since: where the log is now. A seq we already had is kept. */
    position(next: number) {
      loadSeq();
      if (seq === null || next < seq) saveSeq(next);
    },
    /** The log no longer had our gap: open rooms read again; saved rooms resume from their change log when they open. */
    resync(next: number) {
      loadSeq();
      saveSeq(next);
      for (const set of listeners.values())
        for (const listener of set) listener.resync();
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
      return () => {
        set.delete(listener);
        if (!set.size) listeners.delete(roomId);
      };
    },
    /** Waits for the room prefetches still running (tests). */
    settled: () => Promise.all([...chains.values()]).then(() => {}),
  };
  return hub;
}
export type DataflowHub = ReturnType<typeof createDataflowHub>;

/** room.here's heartbeat: the room counts this tab as here for 75 s. */
export const HERE_EVERY_MS = 30_000;
/** A state notice this soon after a live event of its kind is that event's log entry: the change is applied. */
export const LIVE_COVERS_MS = 5_000;

/** The open room without its socket: the same surface as createRoomConnection. It reads the room (room.get, resumed
 *  from the room the session has), then applies, in order and only after that read, each /realtime event for this
 *  room: messages read by id, live events as they are, a lasting change by reading the room again. Commands go by
 *  room.command; room.here every 30 s keeps the tab "here" (online, reads, live events). */
export function createHttpRoomConnection(
  options: RoomConnectionOptions & {
    hub: DataflowHub;
    api: DataflowApi;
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
  // The kinds of the live events that came last, and when: a state change that came live is applied already.
  const seenLive = new Map<string, number>();
  // Everything that reaches the session goes through this chain: a read that started later lands later, so an
  // older read never overwrites a newer one, and nothing lands before the room's first read.
  let chain: Promise<void> = Promise.resolve();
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
      if (!state) return void connection.resync();
      tries = 0;
      live = true;
      options.onEvent(state);
    });
  }
  function here(on: boolean) {
    if (roomId) void options.api.here(roomId, thread, on).catch(() => {});
  }
  function beat() {
    if (disposed) return;
    here(true);
    heartbeat = schedule(beat, HERE_EVERY_MS);
  }
  const connection = {
    start() {
      if (started || disposed) return;
      started = true;
      read();
      stop = options.hub.listen(roomId, {
        notice(notice) {
          if (notice.change === "state") {
            // A lasting change that is not a message. Its live event came first (the Book queues it before the
            // logged one): it is applied, so no read. Else (the tab was away) read the room again (resumed: only
            // what changed), once for a burst.
            const at = notice.what ? seenLive.get(notice.what) : undefined;
            if (at !== undefined && Date.now() - at < LIVE_COVERS_MS) return;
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
          seenLive.set(event.t, Date.now());
          enqueue(() => {
            if (!disposed && live) options.onEvent(event);
          });
        },
        resync: () => read(),
      });
      beat();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      stop();
      for (const timer of [retry, heartbeat, reread])
        if (timer !== undefined) cancel(timer);
      if (started) here(false);
    },
    /** The existing bridge: true = sent (over HTTP, its answer comes later). */
    send(command: RoomCommand) {
      if (disposed || !started) return false;
      void connection.request(command);
      return true;
    },
    async request(command: RoomCommand): Promise<CommandOutcome> {
      if (disposed || !started) return { ok: false, error: "offline" };
      // The thread on screen: room.here's heartbeat carries it from now on (thread.open marks it read now).
      if (command.t === "thread.open") thread = command.thread;
      const out = await options.api.command(roomId, command);
      if (!out) return { ok: false, error: "offline" };
      if (!out.ok) return out;
      // What the socket would have sent to this tab alone (files, doc, history, a repeated send).
      for (const event of out.events)
        enqueue(() => {
          if (!disposed) options.onEvent(event);
        });
      return { ok: true };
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
