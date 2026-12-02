// The ws-me data flow in the browser (web/features/ws-me-dataflow): the flag, the open room without a socket (room.get
// + /realtime events read by id, live events, in order after the room's read), commands over room.command, room.here,
// catch-up (seq kept per account, repeats dropped, resync, events.since) and the background prefetch of saved rooms.
import { expect, test } from "bun:test";
import type { Message, Room, RoomEvent } from "../shared/room";
import type { RoomStateEvent } from "../shared/events";
import type { RoomCache } from "../web/features/room-cache/store";
import { createRootRoomSession } from "../web/features/root-room/session";
import {
  batchEvents,
  createDataflowApi,
  createDataflowHub,
  createHttpRoomConnection,
  dataflowOverride,
  readByIds,
  rememberDataflow,
  rememberedDataflow,
  type DataflowApi,
} from "../web/features/ws-me-dataflow/dataflow";
import { createContentRpcClient } from "../shared/contentRpc";
import { decodePersonalNotice } from "../web/features/home/connection";
import { encodeCall } from "../shared/jsonRpc";

const me = "me@x.com";
const msg = (
  id: number,
  text = `m${id}`,
  extra: Partial<Message> = {},
): Message => ({
  id,
  thread: "main",
  author: "b@x.com",
  ts: id,
  text,
  ...extra,
});
const state = (messages: Message[]): RoomStateEvent =>
  ({
    t: "state",
    me,
    book: { title: "Sala", owner: me },
    members: [me, "b@x.com"],
    messages,
    epics: [],
    online: [],
    suggestions: [],
    at: 5,
  }) as RoomStateEvent;
const memory = () => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
};
const flush = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
};
const deferred = <T>() => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
};

test("the flag: the server decides; the URL/localStorage override works only in development", () => {
  const s = memory();
  expect(dataflowOverride("https://a/b?dataflow=wsme", s, false)).toBe(null);
  expect(dataflowOverride("https://a/b?dataflow=wsme", s, true)).toBe("on");
  expect(dataflowOverride("https://a/b", s, true)).toBe("on");
  expect(dataflowOverride("https://a/b?dataflow=off", s, true)).toBe("off");
  expect(dataflowOverride("https://a/b", null, true)).toBe(null);
  expect(rememberedDataflow(s)).toBe(false);
  rememberDataflow(s, true);
  expect(rememberedDataflow(s)).toBe(true);
  rememberDataflow(s, false);
  expect(rememberedDataflow(s)).toBe(false);
});

test("the /realtime notices decode: room (with state), resync, seq, live", () => {
  expect(
    decodePersonalNotice(
      encodeCall({ t: "room", book: "r1", ids: [3], kind: "edit", seq: 9 }),
    ),
  ).toEqual({ kind: "room", book: "r1", ids: [3], change: "edit", seq: 9 });
  expect(
    decodePersonalNotice(
      encodeCall({
        t: "room",
        book: "r1",
        ids: [],
        kind: "state",
        what: "files",
        seq: 10,
      }),
    ),
  ).toEqual({
    kind: "room",
    book: "r1",
    ids: [],
    change: "state",
    what: "files",
    seq: 10,
  });
  expect(decodePersonalNotice(encodeCall({ t: "resync", seq: 4 }))).toEqual({
    kind: "resync",
    seq: 4,
  });
  expect(decodePersonalNotice(encodeCall({ t: "seq", seq: 4 }))).toEqual({
    kind: "seq",
    seq: 4,
  });
  expect(
    decodePersonalNotice(
      encodeCall({
        t: "live",
        book: "r1",
        event: { t: "typing", id: 1, mode: "x" },
      }),
    ),
  ).toEqual({
    kind: "live",
    book: "r1",
    event: { t: "typing", id: 1, mode: "x" },
  });
});

test("readByIds: one HTTP batch of getMany calls, 100 ids each, duplicates once; a failed call is null", async () => {
  const bodies: { params: { ids: number[] } }[][] = [];
  const client = createContentRpcClient(async (_u, init) => {
    const calls = JSON.parse(String(init?.body));
    bodies.push(calls);
    return Response.json(
      calls.map((c: { id: number; params: { ids: number[] } }) => ({
        jsonrpc: "2.0",
        id: c.id,
        result: {
          items: c.params.ids.map((x) => msg(x)),
          acks: [],
          missing: [],
        },
      })),
    );
  });
  const out = await readByIds(client, "room01", [
    ...Array.from({ length: 150 }, (_, i) => i + 1),
    1,
    2,
  ]);
  expect(bodies).toHaveLength(1);
  expect(bodies[0].map((c) => c.params.ids.length)).toEqual([100, 50]);
  expect(out?.messages).toHaveLength(150);
  const failing = createContentRpcClient(async (_u, init) =>
    Response.json(
      JSON.parse(String(init?.body)).map((c: { id: number }) => ({
        jsonrpc: "2.0",
        id: c.id,
        error: { code: -32001, message: "no" },
      })),
    ),
  );
  expect(await readByIds(failing, "room01", [1])).toBe(null);
});

test("createDataflowApi: room.get keeps the state as sent; a refusal is an answer, a transport error is offline", async () => {
  let answer: unknown = null;
  const client = createContentRpcClient(async (_u, init) => {
    const [c] = JSON.parse(String(init?.body));
    return answer === "down"
      ? new Response("", { status: 502 })
      : Response.json([{ jsonrpc: "2.0", id: c.id, ...(answer as object) }]);
  });
  const api = createDataflowApi(client);
  answer = { result: { ...state([]), extra: 1 } };
  expect(await api.room("room01", "main")).toMatchObject({
    t: "state",
    extra: 1,
  });
  answer = { result: { t: "nope" } };
  expect(await api.room("room01", "main")).toBe(null);
  answer = { error: { code: -32000, message: "unknown thread" } };
  expect(
    await api.command("room01", { t: "msg", thread: "x", text: "y" }),
  ).toEqual({ ok: false, error: "unknown thread" });
  answer = { result: { events: [{ t: "files", files: [] }, { t: "bogus" }] } };
  expect(await api.command("room01", { t: "files.get" })).toEqual({
    ok: true,
    events: [{ t: "files", files: [] }],
  });
  answer = "down";
  expect(await api.command("room01", { t: "files.get" })).toBe(null);
});

function server() {
  const store = new Map<number, Message>();
  const calls: string[] = [];
  let roomRead: (() => Promise<RoomStateEvent | null>) | null = null;
  const a: DataflowApi = {
    byIds: async (_room, ids) => (
      calls.push(`byIds:${ids}`),
      {
        messages: ids.flatMap((x) => (store.has(x) ? [store.get(x)!] : [])),
        acks: [],
        missing: ids.filter((x) => !store.has(x)),
      }
    ),
    room: async (roomId, thread, resume) => (
      calls.push(`room:${roomId}:${thread}:${resume ? "resume" : "full"}`),
      roomRead ? roomRead() : state([...store.values()])
    ),
    command: async (_room, command) => (
      calls.push(`command:${command.t}`),
      command.t === "files.get"
        ? { ok: true, events: [{ t: "files", files: [] }] }
        : command.t === "msg.delete"
          ? { ok: false, error: "no" }
          : { ok: true, events: [] }
    ),
    here: async (roomId, thread, here) =>
      void calls.push(`here:${roomId}:${thread}:${here}`),
    since: async () => null,
  };
  return {
    a,
    store,
    calls,
    setRoomRead: (fn: typeof roomRead) => (roomRead = fn),
  };
}
function open(srv: ReturnType<typeof server>, storage = memory()) {
  const hub = createDataflowHub({ api: srv.a, account: () => me, storage });
  const timers: { fn: () => void; ms: number }[] = [];
  const session = createRootRoomSession({
    url: (id, thread, _code, resume) =>
      `wss://x/ws/${id}?t=${thread}${resume ? `&since=${resume.since}&at=${resume.at}&rev=${resume.rev}` : ""}`,
    acceptIdentity: () => false,
    onOpen: () => {},
    onTransition: () => {},
    onTerminal: () => {},
    connection: (o) =>
      createHttpRoomConnection({
        ...o,
        hub,
        api: srv.a,
        schedule: (fn, ms) => (timers.push({ fn, ms }), timers.length),
        cancel: () => {},
      }),
  });
  session.open("room01");
  const texts = () =>
    session
      .read()
      .room?.messages.map(
        (m) => `${m.id}:${m.text}${m.deleted ? ":deleted" : ""}`,
      );
  return { session, hub, timers, texts, storage };
}

test("the open room: read with room.get (no socket), here every 30 s; messages by id applied in order", async () => {
  const srv = server();
  srv.store.set(1, msg(1));
  const r = open(srv);
  await flush();
  expect(srv.calls.slice(0, 2).sort()).toEqual([
    "here:room01:main:true",
    "room:room01:main:full",
  ]);
  expect(r.timers.find((t) => t.ms === 30_000)).toBeDefined();
  expect(r.session.read().phase).toBe("live");
  srv.store.set(2, msg(2));
  r.hub.receive({ book: "room01", ids: [2], change: "new", seq: 1 });
  srv.store.set(
    1,
    msg(1, "m1 edited", { edited: 7, reactions: { "👍": ["b@x.com"] } }),
  );
  r.hub.receive({ book: "room01", ids: [1], change: "edit", seq: 2 });
  await flush();
  expect(r.texts()).toEqual(["1:m1 edited", "2:m2"]);
  expect(r.session.read().room?.messages[0].reactions).toEqual({
    "👍": ["b@x.com"],
  });
  srv.store.set(2, msg(2, "", { deleted: 8 }));
  r.hub.receive({ book: "room01", ids: [2], change: "delete", seq: 3 });
  await flush();
  expect(r.texts()).toEqual(["1:m1 edited", "2::deleted"]);
  // Leaving the room tells the server at once.
  r.session.leave();
  await flush();
  expect(srv.calls.at(-1)).toBe("here:room01:main:false");
});

test("out of order: a delete that lands before its new still ends deleted; a repeat seq is dropped", async () => {
  const srv = server();
  const r = open(srv);
  await flush();
  srv.store.set(5, msg(5, "", { deleted: 9 }));
  r.hub.receive({ book: "room01", ids: [5], change: "delete", seq: 4 });
  r.hub.receive({ book: "room01", ids: [5], change: "new", seq: 3 });
  r.hub.receive({ book: "room01", ids: [5], change: "delete", seq: 4 });
  await flush();
  // The read is the message as it is now: added, already deleted.
  expect(r.texts()).toEqual(["5::deleted"]);
  // seq 3 came after 4, and 4 again: repeats, dropped (the read for 4 already had the newest message).
  expect(srv.calls.filter((c) => c.startsWith("byIds"))).toEqual(["byIds:5"]);
});

test("an event while the room's read is in flight waits for it: an older read never overwrites a newer message", async () => {
  const srv = server();
  const slow = deferred<RoomStateEvent | null>();
  srv.setRoomRead(() => slow.promise);
  const r = open(srv);
  srv.store.set(1, msg(1, "new text", { edited: 2 }));
  r.hub.receive({ book: "room01", ids: [1], change: "edit", seq: 1 });
  await flush();
  // The read by id has not run yet: it is queued behind the room's read.
  expect(srv.calls.filter((c) => c.startsWith("byIds"))).toEqual([]);
  slow.resolve(state([msg(1, "old text")]));
  await flush();
  expect(r.texts()).toEqual(["1:new text"]);
});

test("live events (typing, online, threads) reach the open room after its read; another room's do not", async () => {
  const srv = server();
  const r = open(srv);
  await flush();
  r.hub.live("room01", { t: "online", online: [me, "b@x.com"] });
  r.hub.live("room01", { t: "bogus" });
  r.hub.live("other1", { t: "online", online: [] });
  await flush();
  expect(r.session.read().room?.online).toEqual([me, "b@x.com"]);
});

test("a lasting change (state) reads the room again, resumed, once for a burst", async () => {
  const srv = server();
  srv.store.set(1, msg(1));
  const r = open(srv);
  await flush();
  r.session.read().room!.rev = 3;
  r.hub.receive({
    book: "room01",
    ids: [],
    change: "state",
    what: "files",
    seq: 1,
  });
  r.hub.receive({
    book: "room01",
    ids: [],
    change: "state",
    what: "epicsPatch",
    seq: 2,
  });
  const reread = r.timers.filter((t) => t.ms === 500);
  expect(reread).toHaveLength(1);
  reread[0].fn();
  await flush();
  expect(srv.calls.filter((c) => c.startsWith("room:"))).toEqual([
    "room:room01:main:full",
    "room:room01:main:resume",
  ]);
});

test("commands over room.command: tab-only answers are applied, a refusal comes back, thread.open moves the heartbeat", async () => {
  const srv = server();
  const r = open(srv);
  await flush();
  expect(
    r.session.send({
      t: "msg",
      thread: "main",
      text: "oi",
      reply_to: 3,
      invite: ["c@x.com"],
      client_id: "abcdefgh12",
    }),
  ).toBe(true);
  expect(await r.session.request({ t: "msg.delete", id: 1 })).toEqual({
    ok: false,
    error: "no",
  });
  expect(await r.session.request({ t: "files.get" })).toEqual({ ok: true });
  await flush();
  expect(r.session.read().room?.files).toEqual([]);
  r.session.selectThread("e1");
  await flush();
  r.timers.find((t) => t.ms === 30_000)!.fn();
  expect(srv.calls).toContain("command:thread.open");
  expect(srv.calls.at(-1)).toBe("here:room01:e1:true");
});

test("seq: kept per account across reloads, learned from {t:seq}, a resync reads the open room again; events.since catches up", async () => {
  const storage = memory();
  const srv = server();
  const r = open(srv, storage);
  await flush();
  expect(r.hub.seq()).toBe(null);
  r.hub.position(7);
  expect(r.hub.seq()).toBe(7);
  r.hub.receive({ book: "room01", ids: [1], change: "new", seq: 8 });
  // A new tab (a reload) of the same account opens /realtime?since=8.
  const again = createDataflowHub({ api: srv.a, account: () => me, storage });
  expect(again.seq()).toBe(8);
  // Another account starts from nothing.
  expect(
    createDataflowHub({ api: srv.a, account: () => "x@y.com", storage }).seq(),
  ).toBe(null);
  r.hub.resync(20);
  expect(r.hub.seq()).toBe(20);
  await flush();
  expect(srv.calls.filter((c) => c.startsWith("room:")).length).toBe(2);
  srv.a.since = async (from) => ({
    seq: 22,
    reset: false,
    events: [
      { book: "room01", ids: [9], change: "new", seq: from + 1 },
      { book: "room01", ids: [9], change: "new", seq: 22 },
    ],
  });
  srv.store.set(9, msg(9));
  await r.hub.catchUp();
  await flush();
  expect(r.hub.seq()).toBe(22);
  expect(r.texts()).toContain("9:m9");
});

test("background prefetch: a saved room that is not open is updated in IndexedDB; an unsaved one is skipped; never over an open room", async () => {
  const saved = new Map<string, Room>();
  saved.set("room02", {
    ...state([msg(1)]),
    id: "room02",
    typing: {},
  } as unknown as Room);
  const cache: RoomCache = {
    load: async (_a, id) => saved.get(id) ?? null,
    save: (_a, room) => void saved.set(room.id, room),
    drop: () => {},
    keep: () => {},
    clear: () => {},
  };
  const srv = server();
  srv.store.set(2, msg(2));
  const hub = createDataflowHub({ api: srv.a, cache, account: () => me });
  hub.receive({ book: "room02", ids: [2], change: "new", seq: 1 });
  hub.receive({ book: "never1", ids: [2], change: "new", seq: 2 });
  hub.receive({
    book: "room02",
    ids: [],
    change: "state",
    what: "files",
    seq: 3,
  });
  await hub.settled();
  expect(saved.get("room02")?.messages.map((m) => m.id)).toEqual([1, 2]);
  expect(srv.calls.filter((c) => c.startsWith("byIds"))).toEqual(["byIds:2"]);
  // The room opens while its prefetch reads: the prefetch does not save over it.
  srv.store.set(3, msg(3));
  const slow = deferred<void>();
  const byIds = srv.a.byIds;
  srv.a.byIds = async (room, ids) => (await slow.promise, byIds(room, ids));
  hub.receive({ book: "room02", ids: [3], change: "new", seq: 4 });
  await flush();
  const stop = hub.listen("room02", {
    notice: () => {},
    live: () => {},
    resync: () => {},
  });
  slow.resolve();
  await hub.settled();
  expect(saved.get("room02")?.messages.map((m) => m.id)).toEqual([1, 2]);
  stop();
});

test("batchEvents: acks first, then the message as it is now (added, then every field)", () => {
  const events = batchEvents({
    messages: [msg(4, "t", { choices: "{}", card: "{}" })],
    acks: [{ id: 4, by: "a", ts: 1 } as never],
    missing: [],
  });
  expect(events.map((e: RoomEvent) => e.t)).toEqual([
    "ackRows",
    "msg",
    "msgEdit",
    "reactions",
    "moved",
    "closed",
    "msgCard",
  ]);
});

test("a state change that came live just before is not read again; a replay without its live event is", async () => {
  const srv = server();
  const r = open(srv);
  await flush();
  r.hub.live("room01", { t: "files", files: [] });
  r.hub.receive({ book: "room01", ids: [], change: "state", what: "files", seq: 1 });
  await flush();
  // The live event was applied, and no read again.
  expect(r.session.read().room?.files).toEqual([]);
  expect(r.timers.filter((t) => t.ms === 500)).toHaveLength(0);
  // The same kind again, with no live event before it (a replay after the socket came back): read.
  r.hub.receive({ book: "room01", ids: [], change: "state", what: "files", seq: 2 });
  expect(r.timers.filter((t) => t.ms === 500)).toHaveLength(1);
});
