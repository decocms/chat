// The ws-me data flow in the browser (web/features/ws-me-dataflow): the flag, the open room without a socket (HTTP
// snapshot + realtime events read by id), sending over HTTP, catch-up gaps, and the background prefetch of saved rooms.
import { expect, test } from "bun:test";
import type { Message, Room, RoomEvent } from "../shared/room";
import type { RoomStateEvent } from "../shared/events";
import type { RoomCache } from "../web/features/room-cache/store";
import { createRootRoomSession } from "../web/features/root-room/session";
import {
  batchEvents,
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
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
};
const flush = () => new Promise((r) => setTimeout(r, 0));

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

test("the realtime room notice decodes; an old app ignores nothing it knew", () => {
  expect(
    decodePersonalNotice(
      encodeCall({ t: "room", book: "r1", ids: [3], kind: "edit", seq: 9 }),
    ),
  ).toEqual({ kind: "room", book: "r1", ids: [3], change: "edit", seq: 9 });
  expect(decodePersonalNotice(encodeCall({ t: "resync", seq: 4 }))).toEqual({
    kind: "resync",
    seq: 4,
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
  const ids = Array.from({ length: 150 }, (_, i) => i + 1);
  const out = await readByIds(client, "room01", [...ids, 1, 2]);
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

function api(over: Partial<DataflowApi> = {}) {
  const store = new Map<number, Message>();
  const posted: unknown[] = [];
  const a: DataflowApi = {
    byIds: async (_room, ids) => ({
      messages: ids.flatMap((x) => (store.has(x) ? [store.get(x)!] : [])),
      acks: [],
      missing: ids.filter((x) => !store.has(x)),
    }),
    post: async (_room, body) => (
      posted.push(body),
      { ok: true, id: 99, thread: body.thread }
    ),
    ...over,
  };
  return { a, store, posted };
}
function open(server: ReturnType<typeof api>, snapshot: () => Message[]) {
  const hub = createDataflowHub({ api: server.a, account: () => me });
  const timers: (() => void)[] = [];
  const reads: string[] = [];
  const events: RoomEvent["t"][] = [];
  const session = createRootRoomSession({
    url: (id, thread, _code, _resume, lite) =>
      `wss://x/ws/${id}?t=${thread}${lite ? "&lite=1" : ""}`,
    acceptIdentity: () => false,
    onOpen: () => {},
    onTransition: (t) => void events.push(t.event.t),
    onTerminal: () => {},
    room: async (roomId) => (reads.push(roomId), state(snapshot())),
    connection: (o) =>
      createHttpRoomConnection({
        ...o,
        hub,
        api: server.a,
        schedule: (fn) => (timers.push(fn), timers.length),
        cancel: () => {},
        roomOf: (url) => ({
          roomId: new URL(url).pathname.split("/")[2],
          lite: new URL(url).searchParams.get("lite") === "1",
        }),
      }),
  });
  session.open("room01");
  return {
    session,
    hub,
    reads,
    events,
    timers,
    texts: () =>
      session
        .read()
        .room?.messages.map(
          (m) => `${m.id}:${m.text}${m.deleted ? ":deleted" : ""}`,
        ),
  };
}

test("the open room: read over HTTP (no socket); realtime events are read by id and applied, in order", async () => {
  const server = api();
  server.store.set(1, msg(1));
  const r = open(server, () => [...server.store.values()]);
  await flush();
  expect(r.reads).toEqual(["room01"]);
  expect(r.session.read().phase).toBe("live");
  expect(r.texts()).toEqual(["1:m1"]);
  server.store.set(2, msg(2));
  r.hub.receive({ book: "room01", ids: [2], change: "new", seq: 1 });
  server.store.set(
    1,
    msg(1, "m1 edited", { edited: 7, reactions: { "👍": ["b@x.com"] } }),
  );
  r.hub.receive({ book: "room01", ids: [1], change: "edit", seq: 2 });
  await flush();
  expect(r.texts()).toEqual(["1:m1 edited", "2:m2"]);
  expect(r.session.read().room?.messages[0].reactions).toEqual({
    "👍": ["b@x.com"],
  });
  server.store.set(2, msg(2, "", { deleted: 8 }));
  r.hub.receive({ book: "room01", ids: [2], change: "delete", seq: 3 });
  await flush();
  expect(r.texts()).toEqual(["1:m1 edited", "2::deleted"]);
  expect(r.hub.seq()).toBe(3);
  // Another room's event does not reach this one.
  r.hub.receive({ book: "other1", ids: [5], change: "new", seq: 4 });
  await flush();
  expect(r.texts()).toHaveLength(2);
});

test("sending: a message goes over HTTP; other commands are not covered yet and answer offline", async () => {
  const server = api();
  const r = open(server, () => []);
  await flush();
  expect(
    r.session.send({
      t: "msg",
      thread: "main",
      text: "oi",
      client_id: "abcdefgh12",
    }),
  ).toBe(true);
  await flush();
  expect(server.posted).toEqual([
    { text: "oi", thread: "main", client_id: "abcdefgh12" },
  ]);
  expect(await r.session.request({ t: "msg.edit", id: 1, text: "x" })).toEqual({
    ok: false,
    error: "offline",
  });
});

test("a catch-up gap (resync) or a failed read reads the room again over HTTP, with backoff", async () => {
  const server = api();
  let fail = false;
  const r = open(server, () => [msg(1)]);
  await flush();
  r.hub.resync(10);
  expect(r.hub.seq()).toBe(10);
  expect(r.timers).toHaveLength(1);
  r.timers.shift()!();
  await flush();
  expect(r.reads).toEqual(["room01", "room01"]);
  // A failed read by id: the room is read again.
  server.a.byIds = async () =>
    fail ? null : { messages: [], acks: [], missing: [] };
  fail = true;
  r.hub.receive({ book: "room01", ids: [3], change: "new", seq: 11 });
  await flush();
  expect(r.timers).toHaveLength(1);
});

test("background prefetch: an event for a saved room that is not open updates it in IndexedDB; an unsaved one is skipped", async () => {
  const saved = new Map<string, Room>();
  const base = { ...state([msg(1)]), id: "room02" } as unknown as Room;
  saved.set("room02", { ...base, typing: {} });
  const cache: RoomCache = {
    load: async (_a, id) => saved.get(id) ?? null,
    save: (_a, room) => void saved.set(room.id, room),
    drop: () => {},
    keep: () => {},
    clear: () => {},
  };
  const server = api();
  server.store.set(2, msg(2));
  const reads: number[][] = [];
  const byIds = server.a.byIds;
  server.a.byIds = async (room, ids) => (
    reads.push([...ids]),
    byIds(room, ids)
  );
  const hub = createDataflowHub({ api: server.a, cache, account: () => me });
  hub.receive({ book: "room02", ids: [2], change: "new", seq: 1 });
  hub.receive({ book: "never1", ids: [2], change: "new", seq: 2 });
  await hub.settled();
  expect(saved.get("room02")?.messages.map((m) => m.id)).toEqual([1, 2]);
  expect(reads).toEqual([[2]]);
});

test("batchEvents: acks first, then a full patch for an edit (text, reactions, thread, choices, card)", () => {
  const events = batchEvents(
    {
      messages: [msg(4, "t", { choices: "{}", card: "{}" })],
      acks: [{ id: 4, by: "a", ts: 1 } as never],
      missing: [],
    },
    "edit",
  );
  expect(events.map((e) => e.t)).toEqual([
    "ackRows",
    "msgEdit",
    "reactions",
    "moved",
    "closed",
    "msgCard",
  ]);
});
