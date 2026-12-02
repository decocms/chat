// The ws-me data flow's room events in the Person DO (src/person.ts): numbered, kept in a bounded log, sent to the
// app sockets only, and replayed for /ws-me?since=<seq> (or {t:"resync"} when the log no longer has the gap).
import { expect, mock, test } from "bun:test";
import { decodeCall } from "../shared/jsonRpc";
mock.module("cloudflare:workers", () => ({
  DurableObject: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
  WorkerEntrypoint: class {},
  env: {},
}));
(
  globalThis as { WebSocketRequestResponsePair?: unknown }
).WebSocketRequestResponsePair = class {};
const { Person, ROOM_LOG } = await import("../src/person");

type Sock = { tags: string[]; sent: string[]; send(s: string): void };
const sock = (tags: string[]): Sock => ({
  tags,
  sent: [],
  send(s) {
    this.sent.push(s);
  },
});
function fixture() {
  const data = new Map<string, unknown>();
  const app = sock(["jsonrpc", "app"]);
  const accepted: Sock[] = [];
  const hub = sock(["tagged", "m:mac"]);
  const storage = {
    get: async (k: string) => data.get(k),
    put: async (k: string | Record<string, unknown>, v?: unknown) => {
      if (typeof k === "string") data.set(k, v);
      else for (const [key, value] of Object.entries(k)) data.set(key, value);
    },
    delete: async (k: string) => data.delete(k),
    list: async (o: { start?: string; end?: string; prefix?: string }) =>
      new Map(
        [...data.entries()]
          .filter(([k]) =>
            o.prefix
              ? k.startsWith(o.prefix)
              : (!o.start || k >= o.start) && (!o.end || k < o.end),
          )
          .sort(([a], [b]) => (a < b ? -1 : 1)),
      ),
  };
  const ctx = {
    storage,
    setWebSocketAutoResponse: () => {},
    getWebSockets: (tag?: string) =>
      [app, hub, ...accepted].filter((s) => !tag || s.tags.includes(tag)),
    // A socket opened with ?since gets its catch-up inside this, before any other event can run.
    blockConcurrencyWhile: async (fn: () => Promise<unknown>) => fn(),
    acceptWebSocket: (s: Sock, tags: string[]) => {
      s.tags = tags;
      accepted.push(s);
    },
    getTags: (s: Sock) => s.tags,
    waitUntil: () => {},
  };
  const person = new Person(
    ctx as unknown as ConstructorParameters<typeof Person>[0],
    {} as ConstructorParameters<typeof Person>[1],
  );
  const poke = (ids: number[], kind = "new") =>
    person.fetch(
      new Request("https://person/poke", {
        method: "POST",
        body: JSON.stringify({ t: "room", book: "r1", ids, kind }),
      }),
    );
  const catchUp = (s: Sock, since: number | null, path = "/realtime") =>
    person.openAppSocket(
      s as unknown as WebSocket,
      new URL(`https://x${path}${since === null ? "" : `?since=${since}`}`),
    );
  const events = (s: Sock) =>
    s.sent.map((x) => {
      const call = decodeCall(x);
      return call.ok ? call.message : null;
    });
  return { person, app, hub, data, poke, catchUp, events, sock };
}

test("a room event gets the next seq and goes to the app's sockets, not to a CLI hub", async () => {
  const f = fixture();
  await f.poke([1]);
  await f.poke([2], "edit");
  expect(f.events(f.app)).toEqual([
    { t: "room", book: "r1", ids: [1], kind: "new", seq: 1 },
    { t: "room", book: "r1", ids: [2], kind: "edit", seq: 2 },
  ]);
  expect(f.hub.sent).toEqual([]);
});

test("?since replays what the socket missed, in order; nothing when it is up to date", async () => {
  const f = fixture();
  for (const id of [1, 2, 3, 4]) await f.poke([id]);
  const back = f.sock(["jsonrpc", "app"]);
  await f.catchUp(back, 2);
  expect(f.events(back).map((e) => (e as { seq: number }).seq)).toEqual([3, 4]);
  const fresh = f.sock(["jsonrpc", "app"]);
  await f.catchUp(fresh, 4);
  expect(fresh.sent).toEqual([]);
});

test("the log is bounded: a gap older than it, or a seq from the future, gets resync", async () => {
  const f = fixture();
  for (let id = 1; id <= ROOM_LOG + 5; id++) await f.poke([id]);
  expect([...f.data.keys()].filter((k) => k.startsWith("e:")).length).toBe(
    ROOM_LOG,
  );
  const old = f.sock(["jsonrpc", "app"]);
  await f.catchUp(old, 1);
  expect(f.events(old)).toEqual([{ t: "resync", seq: ROOM_LOG + 5 }]);
  const future = f.sock(["jsonrpc", "app"]);
  await f.catchUp(future, ROOM_LOG + 99);
  expect(f.events(future)).toEqual([{ t: "resync", seq: ROOM_LOG + 5 }]);
  // The oldest one the log still has is enough.
  const edge = f.sock(["jsonrpc", "app"]);
  await f.catchUp(edge, 5);
  expect(f.events(edge)).toHaveLength(ROOM_LOG);
});

test("GET /events (the content API's events.since) answers from the same log", async () => {
  const f = fixture();
  for (const id of [1, 2, 3]) await f.poke([id]);
  const r = await f.person.fetch(new Request("https://person/events?since=1"));
  expect(await r.json()).toEqual({
    events: [2, 3].map((id) => ({
      t: "room",
      book: "r1",
      ids: [id],
      kind: "new",
      seq: id,
    })),
    seq: 3,
    reset: false,
  });
  expect(
    await (
      await f.person.fetch(new Request("https://person/events?since=9"))
    ).json(),
  ).toEqual({ events: [], seq: 3, reset: true });
});

test("a socket without since learns the current seq; the old name /ws-me gets nothing new", async () => {
  const f = fixture();
  for (const id of [1, 2]) await f.poke([id]);
  const fresh = f.sock([]);
  await f.catchUp(fresh, null);
  expect(f.events(fresh)).toEqual([{ t: "seq", seq: 2 }]);
  const old = f.sock([]);
  await f.catchUp(old, 0, "/ws-me");
  expect(old.sent).toEqual([]);
  // Accepted as an app socket: the next room event reaches it, after its catch-up.
  await f.poke([3]);
  expect(f.events(fresh).at(-1)).toMatchObject({ t: "room", seq: 3 });
});

test("a live event goes to the app sockets only and is not logged", async () => {
  const f = fixture();
  await f.person.fetch(
    new Request("https://person/poke", {
      method: "POST",
      body: JSON.stringify({
        t: "live",
        book: "r1",
        event: { t: "typing", id: 1, mode: "x" },
      }),
    }),
  );
  expect(f.events(f.app)).toEqual([
    { t: "live", book: "r1", event: { t: "typing", id: 1, mode: "x" } },
  ]);
  expect(f.hub.sent).toEqual([]);
  expect([...f.data.keys()].filter((k) => k.startsWith("e:"))).toEqual([]);
});

test("a Book's outbox (an array, one call): each event in order; room events numbered and logged, live ones not", async () => {
  const f = fixture();
  await f.person.fetch(
    new Request("https://person/poke", {
      method: "POST",
      body: JSON.stringify([
        { t: "live", book: "r1", event: { t: "typing", id: 1, mode: "w" } },
        { t: "room", book: "r1", ids: [1, 2], kind: "new" },
        { t: "room", book: "r1", ids: [], kind: "state", what: "meta" },
      ]),
    }),
  );
  expect(f.events(f.app)).toEqual([
    { t: "live", book: "r1", event: { t: "typing", id: 1, mode: "w" } },
    { t: "room", book: "r1", ids: [1, 2], kind: "new", seq: 1 },
    { t: "room", book: "r1", ids: [], kind: "state", what: "meta", seq: 2 },
  ]);
  expect([...f.data.keys()].filter((k) => k.startsWith("e:"))).toHaveLength(2);
  expect(f.hub.sent).toEqual([]);
});

test("a hub that keeps replicas (tag hub) gets the room events, never the live ones, and is not presence", async () => {
  const f = fixture();
  const replicaHub = f.sock(["jsonrpc", "m:mac2", "hub"]);
  f.data.set("email", "a@x.com");
  // The fixture's sockets are fixed: add this one by accepting it as the Person does.
  const accept = f.person as unknown as { ctx: { acceptWebSocket(s: unknown, t: string[]): void } };
  accept.ctx.acceptWebSocket(replicaHub, ["jsonrpc", "m:mac2", "hub"]);
  await f.poke([7]);
  await f.person.fetch(
    new Request("https://person/poke", {
      method: "POST",
      body: JSON.stringify({ t: "live", book: "r1", event: { t: "typing" } }),
    }),
  );
  expect(f.events(replicaHub)).toEqual([
    { t: "room", book: "r1", ids: [7], kind: "new", seq: 1 },
  ]);
  // The plain hub socket (no tag) still gets none.
  expect(f.hub.sent).toEqual([]);
  expect(f.events(f.app).map((e) => (e as { t: string }).t)).toEqual([
    "room",
    "live",
  ]);
});
