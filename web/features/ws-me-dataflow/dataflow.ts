// The ws-me data flow (Gimenes's prototype, docs/content-rpc.md): the app keeps only its own socket (/realtime). It
// carries content-free room events ({t:"room", book, ids, kind, seq}); the content comes over HTTP: the room's
// snapshot (GET /api/books/:id/room) and the messages by id (POST /api/rpc, messages.getMany). The open room has no
// /ws/:id socket: a connection that speaks HTTP stands in for it (createHttpRoomConnection).
// On per person from the server (/api/me flags, src/flags.ts). In development only, ?dataflow=wsme / ?dataflow=off
// overrides it (kept in localStorage).
import type { CommandOutcome, RoomCommand } from "../../../shared/commands";
import type { Message, Room, RoomEvent } from "../../../shared/room";
import type { PostMessageResult } from "../../../shared/schemas";
import type { Ack } from "../../../shared/room";
import type { ContentRpcClient } from "../../../shared/contentRpc";
import type { RoomConnectionOptions } from "../../app/roomConnection";
import { reduceRoom } from "../../app/roomStore";
import type { RoomNotice } from "../home/connection";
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

/** The room events that bring a message read over HTTP into a room (roomStore.reduceRoom): a new one is a `msg`; a
 *  change is the patch events for each field a change can touch (text, deleted, reactions, choices, card, thread). */
export function messageEvents(
  m: Message,
  change: RoomNotice["change"],
): RoomEvent[] {
  if (change === "new") return [{ t: "msg", m }];
  if (change === "delete" || m.deleted)
    return [
      { t: "msgEdit", id: m.id, text: "", deleted: m.deleted ?? Date.now() },
    ];
  return [
    {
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
export function batchEvents(
  read: MessagesByIds,
  change: RoomNotice["change"],
): RoomEvent[] {
  return [
    ...(read.acks.length ? [{ t: "ackRows" as const, acks: read.acks }] : []),
    ...read.messages.flatMap((m) => messageEvents(m, change)),
  ];
}

export type DataflowApi = {
  byIds(roomId: string, ids: readonly number[]): Promise<MessagesByIds | null>;
  post(
    roomId: string,
    body: {
      text: string;
      thread: string;
      client_id?: string;
      files?: string[];
    },
  ): Promise<PostMessageResult | null>;
};

/** One tab's ws-me room events: the open room's connection listens; a cached room that is not open is updated in
 *  IndexedDB (background prefetch). seq: the newest event seen, for /ws-me?since=. */
export function createDataflowHub(options: {
  api: DataflowApi;
  cache?: RoomCache;
  account(): string | null;
}) {
  const listeners = new Map<string, Set<(notice: RoomNotice) => void>>();
  const resyncs = new Set<() => void>();
  let seq: number | null = null;
  // One prefetch per room at a time; what arrives meanwhile waits for it (in order).
  const chains = new Map<string, Promise<void>>();
  async function prefetch(notice: RoomNotice) {
    const account = options.account();
    if (!account || !options.cache) return;
    const saved = await options.cache.load(account, notice.book);
    // Only rooms already saved: a room never opened here is read whole when it opens.
    if (!saved) return;
    const read = await options.api.byIds(notice.book, notice.ids);
    if (!read) return;
    let room: Room | null = saved;
    for (const event of batchEvents(read, notice.change))
      room = room && reduceRoom(room, event, notice.book);
    if (room) options.cache.save(account, room);
  }
  return {
    /** The seq for the next /ws-me?since=, or null before the first event. */
    seq: () => seq,
    receive(notice: RoomNotice) {
      if (notice.seq !== undefined) seq = Math.max(seq ?? 0, notice.seq);
      const open = listeners.get(notice.book);
      if (open?.size) {
        for (const listener of open) listener(notice);
        return;
      }
      const prior = chains.get(notice.book) ?? Promise.resolve();
      const next = prior.then(() => prefetch(notice)).catch(() => {});
      chains.set(notice.book, next);
      void next.then(() => {
        if (chains.get(notice.book) === next) chains.delete(notice.book);
      });
    },
    /** The log no longer had our gap: open rooms read again over HTTP; saved rooms resume when they open. */
    resync(next: number) {
      seq = next;
      for (const listener of resyncs) listener();
    },
    listen(
      roomId: string,
      listener: (notice: RoomNotice) => void,
      resync: () => void,
    ) {
      const set = listeners.get(roomId) ?? new Set();
      set.add(listener);
      listeners.set(roomId, set);
      resyncs.add(resync);
      return () => {
        set.delete(listener);
        if (!set.size) listeners.delete(roomId);
        resyncs.delete(resync);
      };
    },
    /** Waits for the room prefetches still running (tests). */
    settled: () => Promise.all([...chains.values()]).then(() => {}),
  };
}
export type DataflowHub = ReturnType<typeof createDataflowHub>;

/** The open room without its socket: the same surface as createRoomConnection. It says hello (the session reads the
 *  room over HTTP, as for a light socket: root-room/session.ts), then turns each ws-me event for this room into the
 *  socket's events, with the messages read by id. Sending: a message goes by POST /api/books/:id/post; other commands
 *  are not covered under the flag yet and answer "offline". */
export function createHttpRoomConnection(
  options: RoomConnectionOptions & {
    hub: DataflowHub;
    api: DataflowApi;
    /** The room and thread named by the session's socket URL (/ws/<id>?t=). */
    roomOf(url: string): { roomId: string; lite: boolean };
  },
) {
  const schedule = options.schedule ?? setTimeout;
  const cancel = options.cancel ?? clearTimeout;
  let disposed = false,
    started = false,
    roomId: string | null = null,
    retry: ReturnType<typeof setTimeout> | number | undefined,
    tries = 0,
    stop = () => {};
  // In order: each batch's events go out after the previous one's.
  let chain: Promise<void> = Promise.resolve();
  function hello() {
    if (disposed) return;
    retry = undefined;
    // The session's url() picks lite; after a failed HTTP read it asks once without lite. There is no socket to send
    // the state, so ask again: the next one is lite.
    let at = options.roomOf(options.url(""));
    if (!at.lite) at = options.roomOf(options.url(""));
    roomId = at.roomId;
    options.onEvent({ t: "hello", at: Date.now() });
  }
  function onNotice(notice: RoomNotice) {
    const room = roomId;
    chain = chain.then(async () => {
      if (disposed || !room) return;
      const read = await options.api.byIds(room, notice.ids);
      if (disposed || roomId !== room) return;
      if (!read) return void connection.resync();
      tries = 0;
      for (const event of batchEvents(read, notice.change))
        options.onEvent(event);
    });
  }
  const connection = {
    start() {
      if (started || disposed) return;
      started = true;
      hello();
      if (roomId)
        stop = options.hub.listen(roomId, onNotice, () => connection.resync());
    },
    dispose() {
      disposed = true;
      stop();
      if (retry !== undefined) cancel(retry);
    },
    send(command: RoomCommand) {
      if (command.t !== "msg" || !roomId || disposed) return false;
      void connection.request(command);
      return true;
    },
    async request(command: RoomCommand): Promise<CommandOutcome> {
      if (command.t !== "msg" || !roomId || disposed)
        return { ok: false, error: "offline" };
      const out = await options.api.post(roomId, {
        text: command.text ?? "",
        thread: command.thread,
        ...(command.client_id ? { client_id: command.client_id } : {}),
        ...(command.files?.length ? { files: command.files } : {}),
      });
      if (!out) return { ok: false, error: "offline" };
      return out.ok ? { ok: true } : { ok: false, error: out.error };
    },
    /** Read the room again over HTTP (a failed read, a catch-up gap), with backoff. */
    resync() {
      if (disposed || retry !== undefined) return;
      retry = schedule(hello, Math.min(30_000, 1000 * 2 ** tries++));
    },
  };
  return connection;
}
