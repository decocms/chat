// The read-only adapter against a fake server. The fake runs the real endpoint code (src/contentRpc.ts) with the CLI
// grant's rule, over invented messages. No network, no real account.
import { expect, spyOn, test } from "bun:test";
import {
  CONTENT_READS,
  handleContentRpc,
  type ContentPorts,
} from "../../../src/contentRpc";
import { ContentMethods } from "../../../shared/contentRpc";
import type { Message } from "../../../shared/room";
import { createCore, DEFAULTS } from "../core/core";
import type { Config, Effect, Input } from "../core/types";
import { createDb } from "../sim/db";
import {
  ALLOWED,
  createPageHandler,
  createReadOnlyFetch,
  createThreadSource,
  Refused,
} from "./read-only";

const BEARER = "fake-bearer-for-tests";
const ROOM = "aaaaaaaaaa01",
  OTHER = "aaaaaaaaaa02",
  NOT_MINE = "aaaaaaaaaa03";
const ORIGIN = "http://localhost:9";
const SECRET_TEXT = "invented private text";

function fakeServer() {
  const rooms = new Map<string, Message[]>(
    [ROOM, OTHER, NOT_MINE].map((r) => [r, []]),
  );
  const members = new Set([ROOM, OTHER]);
  const log: {
    t: "room";
    book: string;
    ids: number[];
    kind: "new" | "edit" | "delete" | "state";
    seq: number;
  }[] = [];
  let ids = 0,
    seq = 0,
    dropped = 0;
  const seen: { url: string; init: RequestInit; methods: string[] }[] = [];
  const no = () => {
    throw new Error("The fake must never get here.");
  };
  const ports: ContentPorts = {
    isMember: async (room) => members.has(room),
    byIds: async (room, wanted) => {
      const messages = rooms.get(room)!.filter((m) => wanted.includes(m.id));
      return {
        messages,
        acks: [],
        missing: wanted.filter((id) => !messages.some((m) => m.id === id)),
      };
    },
    page: async (room, q) => {
      const all = rooms
        .get(room)!
        .filter((m) => m.thread === q.thread && m.id < (q.before ?? Infinity));
      return {
        messages: all.slice(-q.limit),
        acks: [],
        more: all.length > q.limit,
      };
    },
    eventsSince: async (since) =>
      since < dropped && since > 0
        ? { events: [], seq, reset: true }
        : { events: log.filter((e) => e.seq > since), seq, reset: false },
    roomState: no,
    agents: no,
    command: no,
    here: no,
    call: no,
  };
  const tell = (
    book: string,
    kind: (typeof log)[number]["kind"],
    list: number[],
  ) => log.push({ t: "room", book, ids: list, kind, seq: ++seq });
  let broken = 0;
  return {
    seen,
    members,
    rooms,
    fail: (n: number) => (broken = n),
    post(room: string, thread: string, text = SECRET_TEXT) {
      const id = ++ids;
      rooms
        .get(room)!
        .push({ id, thread, author: "bia@example.test", ts: id, text });
      tell(room, "new", [id]);
      return id;
    },
    edit(room: string, id: number, text: string) {
      const list = rooms.get(room)!;
      const at = list.findIndex((m) => m.id === id);
      list[at] = { ...list[at]!, text, edited: 1 };
      tell(room, "edit", [id]);
    },
    vanish(room: string, id: number) {
      rooms.set(
        room,
        rooms.get(room)!.filter((m) => m.id !== id),
      );
      tell(room, "delete", [id]);
    },
    state: (room: string) => tell(room, "state", []),
    loseLog() {
      dropped = seq + 1;
      seq += 2;
    },
    fetch: async (url: string, init?: RequestInit) => {
      const body = String(init!.body);
      seen.push({
        url,
        init: init!,
        methods: (JSON.parse(body) as { method: string }[]).map(
          (c) => c.method,
        ),
      });
      if (broken-- > 0) throw new Error(`connect failed ${url}`);
      if (
        new Headers(init!.headers).get("authorization") !== `Bearer ${BEARER}`
      )
        return new Response("", { status: 401 });
      return new Response(
        await handleContentRpc(body, ports, () => {}, CONTENT_READS),
        { status: 200, headers: { "set-cookie": "s=1" } },
      );
    },
  };
}
type Fake = ReturnType<typeof fakeServer>;
const connect = (fake: Fake, rooms = [ROOM, OTHER, NOT_MINE]) =>
  createReadOnlyFetch({
    origin: ORIGIN,
    bearer: () => BEARER,
    rooms,
    fetch: fake.fetch,
  });
const call = (method: string, params: unknown, id: unknown = 1) => ({
  method: "POST",
  body: JSON.stringify([{ jsonrpc: "2.0", id, method, params }]),
});
const refusal = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (error) {
    return error instanceof Refused ? error.rule : `other: ${String(error)}`;
  }
  return "went out";
};

test("only three methods go out; every other one stops before the network", async () => {
  const fake = fakeServer();
  const up = connect(fake);
  const params = {
    room: ROOM,
    thread: "main",
    id: 1,
    ids: [1],
    seq: 0,
    command: { t: "typing.end", thread: "main" },
  };
  for (const method of [
    ...Object.keys(ContentMethods),
    "rooms.list",
    "",
    "MESSAGES.LIST",
    "messages.list ",
    "__proto__",
  ])
    if (!ALLOWED.some((m) => m === method))
      expect(await refusal(up.fetch(up.url, call(method, params)))).toBe(
        "method",
      );
  expect(
    await refusal(
      up.fetch(up.url, {
        method: "POST",
        body: JSON.stringify([
          { jsonrpc: "2.0", id: 1, method: "events.since", params: { seq: 0 } },
          { jsonrpc: "2.0", id: 2, method: "room.here", params },
        ]),
      }),
    ),
  ).toBe("method");
  expect(fake.seen).toHaveLength(0);
  expect(up.report().requests).toBe(0);
  for (const method of ALLOWED)
    expect(await refusal(up.fetch(up.url, call(method, params)))).toBe(
      "went out",
    );
  expect(fake.seen.flatMap((s) => s.methods)).toEqual([...ALLOWED]);
});

test("another URL, room, verb or shape stops before the network too", async () => {
  const fake = fakeServer();
  const up = connect(fake, [ROOM]);
  const good = call("messages.list", { room: ROOM });
  for (const url of [
    `${ORIGIN}/api/me`,
    `${ORIGIN}/api/rpc?x=1`,
    `${ORIGIN}/api/rpc/../me`,
    "https://example.test/api/rpc",
    "/api/rpc",
  ])
    expect(await refusal(up.fetch(url, good))).toBe("url");
  expect(
    await refusal(up.fetch(up.url, call("messages.list", { room: OTHER }))),
  ).toBe("room");
  expect(
    await refusal(
      up.fetch(up.url, call("messages.getMany", { room: OTHER, ids: [1] })),
    ),
  ).toBe("room");
  for (const init of [
    undefined,
    { ...good, method: "GET" },
    { ...good, method: "PUT" },
    { method: "POST" },
    { method: "POST", body: "{" },
    { method: "POST", body: "[]" },
    {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "events.since",
        params: { seq: 0 },
      }),
    },
    call("events.since", { seq: 0 }, null),
    call("messages.list", { room: ROOM, limit: 5000 }),
    call("messages.list", [ROOM]),
  ])
    expect(await refusal(up.fetch(up.url, init))).toBe("body");
  expect(fake.seen).toHaveLength(0);
  // What was not checked does not go: it is not in the new body.
  await up.fetch(up.url, call("messages.list", { room: ROOM, extra: "x" }));
  expect(String(fake.seen[0]!.init.body)).not.toContain("extra");
  expect(fake.seen[0]!.init.redirect).toBe("error");
  expect(() =>
    createReadOnlyFetch({
      origin: "http://example.test",
      bearer: () => BEARER,
      rooms: [ROOM],
      fetch: fake.fetch,
    }),
  ).toThrow(Refused);
});

test("the server refuses the rest by itself with a CLI grant, and a room without membership", async () => {
  const fake = fakeServer();
  // Straight to the fake, around the adapter: the second lock.
  for (const method of ["room.here", "room.command"]) {
    const response = await fake.fetch(`${ORIGIN}/api/rpc`, {
      ...call(method, {
        room: ROOM,
        command: { t: "typing.end", thread: "main" },
      }),
      headers: { authorization: `Bearer ${BEARER}` },
    });
    expect(
      ((await response.json()) as { error: { code: number } }[])[0]!.error.code,
    ).toBe(-32601);
  }
  const source = createThreadSource(
    connect(fake),
    [
      { room: NOT_MINE, thread: "main" },
      { room: ROOM, thread: "main" },
    ],
    1000,
  );
  const key = `${source.aliasOf(NOT_MINE)}/main`;
  expect(
    await source.answer({ t: "window", key, since: 0, limit: 60 }),
  ).toEqual({ t: "fail", reason: "forbidden" });
  const list = await source.answer({
    t: "list",
    after: 0,
    before: null,
    whole: [],
    limit: 50,
  });
  expect(list).toMatchObject({ t: "list", rooms: [source.aliasOf(ROOM)!] });
});

test("versions move for a new message, an edit and a delete, only in their thread", async () => {
  const fake = fakeServer();
  const first = fake.post(ROOM, "main");
  fake.post(ROOM, "t1");
  const source = createThreadSource(
    connect(fake),
    [
      { room: ROOM, thread: "main" },
      { room: ROOM, thread: "t1" },
    ],
    1000,
  );
  const list = async (after: number) => {
    const got = await source.answer({
      t: "list",
      after,
      before: null,
      whole: [],
      limit: 50,
    });
    if (got.t !== "list") throw new Error(got.t);
    return got;
  };
  let head = (await list(0)).head;
  const moved = async () => {
    const got = await list(head);
    head = got.head;
    return got.rows.map((r) => r.key).sort();
  };
  expect(await moved()).toEqual([]);
  await source.answer({ t: "window", key: "c1/main", since: 0, limit: 60 });
  fake.edit(ROOM, first, "new text");
  expect(await moved()).toEqual(["c1/main"]);
  fake.post(ROOM, "t1");
  fake.state(ROOM);
  expect(await moved()).toEqual(["c1/t1"]);
  fake.vanish(ROOM, first);
  expect(await moved()).toEqual(["c1/main"]);
  fake.post(ROOM, "not chosen");
  fake.post(OTHER, "main");
  expect(await moved()).toEqual([]);
  // The log lost events: every thread is read again.
  fake.loseLog();
  expect(await moved()).toEqual(["c1/main", "c1/t1"]);
  // A read that fails is made again from the same place.
  fake.post(ROOM, "t1");
  fake.fail(1);
  expect(
    await source.answer({
      t: "list",
      after: head,
      before: null,
      whole: [],
      limit: 50,
    }),
  ).toEqual({ t: "fail", reason: "network" });
  expect(await moved()).toEqual(["c1/t1"]);
  // A cursor from before a restart cannot be answered.
  expect((await list(500)).reset).toBe(true);
});

test("the page before a message, also when the process does not have its cursor", async () => {
  const fake = fakeServer();
  for (let i = 0; i < 250; i++) fake.post(ROOM, "main");
  const make = () =>
    createThreadSource(connect(fake), [{ room: ROOM, thread: "main" }], 1000);
  const warm = make();
  const window = await warm.answer({
    t: "window",
    key: "c1/main",
    since: 0,
    limit: 60,
  });
  expect(window).toMatchObject({ more: true });
  for (const source of [warm, make()])
    for (const before of [191, 101, 51]) {
      const page = await source.answer({
        t: "page",
        key: "c1/main",
        before,
        limit: 50,
      });
      if (page.t !== "page") throw new Error(page.t);
      // After a restart the page can be shorter, never with a hole.
      const ids = page.messages.map((m) => m.id);
      const n = source === warm ? 50 : ids.length;
      expect(n).toBeGreaterThan(0);
      expect(ids).toEqual(Array.from({ length: n }, (_, i) => before - n + i));
      expect(page.more).toBe(before - n > 1);
    }
});

test("the core ends with the server's messages over the adapter, and opens a saved thread with no request", async () => {
  const fake = fakeServer();
  const ids = Array.from({ length: 80 }, () => fake.post(ROOM, "main"));
  fake.post(OTHER, "t1");
  const up = connect(fake);
  const source = createThreadSource(
    up,
    [
      { room: ROOM, thread: "main" },
      { room: OTHER, thread: "t1" },
    ],
    1000,
  );
  const config: Config<Message> = {
    ...DEFAULTS,
    size: (m) => JSON.stringify(m).length,
    snippet: (m) => m.text.slice(0, 120),
  };
  const db = createDb<Message>(config);
  const core = createCore<Message>(config);
  let clock = 0;
  async function give(input: Input<Message>) {
    const queue: Input<Message>[] = [input];
    while (queue.length) {
      const effects: Effect<Message>[] = core.handle(queue.shift()!, clock);
      for (const e of effects)
        if (e.t === "http") {
          const answer = await source.answer(e.call);
          queue.push({ t: "answer", id: e.id, lane: e.lane, answer, bytes: 1 });
        } else if (e.t === "tx")
          queue.push({ t: "tx", id: e.id, result: db.run(e.op) });
        else if (e.t === "timer") {
          clock += e.ms;
          queue.push({ t: "timer", id: e.id });
        }
    }
  }
  const shown = () => core.view().messages.map((m) => [m.id, m.text]);
  const truth = () =>
    fake.rooms
      .get(ROOM)!
      .slice(-60)
      .map((m) => [m.id, m.text]);
  await give({ t: "leader", on: true });
  await give({ t: "login", account: "me" });
  await give({ t: "open", key: "c1/main" });
  expect(shown()).toEqual(truth());
  await give({ t: "open", key: "c2/t1" });
  const before = up.report().requests;
  await give({ t: "open", key: "c1/main" });
  expect(up.report().requests).toBe(before);
  expect(shown()).toEqual(truth());
  fake.edit(ROOM, ids.at(-1)!, "edited");
  fake.post(ROOM, "main", "newest");
  fake.fail(1);
  await give({ t: "resume" });
  expect(shown().slice(-60)).toEqual(truth());
  // The room is lost: nothing of it stays.
  fake.members.delete(ROOM);
  fake.post(ROOM, "main", "after the loss");
  await give({ t: "resume" });
  expect(core.view().messages).toEqual([]);
  expect([...db.windows.keys()]).toEqual(["c2/t1"]);
});

test("the bearer, texts, URLs and room ids are in no report, error, log or answer header", async () => {
  const fake = fakeServer();
  fake.post(ROOM, "main");
  const logs = (["log", "info", "warn", "error", "debug"] as const).map((k) =>
    spyOn(console, k).mockImplementation(() => {}),
  );
  const up = connect(fake, [ROOM]);
  const source = createThreadSource(up, [{ room: ROOM, thread: "main" }], 1000);
  const pageKey = "k".repeat(32);
  const page = createPageHandler(source, up, { host: "localhost:1", pageKey });
  const ask = (path: string, init: RequestInit = {}) =>
    page(
      new Request(`http://localhost:1${path}`, {
        ...init,
        headers: {
          "x-page-key": pageKey,
          ...(init.headers as Record<string, string>),
        },
      }),
    );
  const post = (body: unknown, headers = {}) =>
    ask("/call", { method: "POST", body: JSON.stringify(body), headers });
  const window = await post({
    t: "window",
    key: "c1/main",
    since: 0,
    limit: 60,
  });
  const answer = await window.text();
  // The page gets the messages, and nothing that opens the door.
  expect(answer).toContain(SECRET_TEXT);
  expect(answer).not.toContain(ROOM);
  expect(window.headers.get("set-cookie")).toBeNull();
  const errors: string[] = [];
  fake.fail(2);
  await up
    .fetch(up.url, call("events.since", { seq: 0 }))
    .catch((e: unknown) =>
      errors.push(
        String(e),
        String((e as Error).stack),
        String((e as Error).cause),
      ),
    );
  await up
    .fetch(up.url, call("room.here", { room: ROOM }))
    .catch((e: unknown) => errors.push(String(e)));
  expect(
    await (
      await post({ t: "window", key: "c1/main", since: 0, limit: 60 })
    ).json(),
  ).toEqual({ t: "fail", reason: "network" });
  const report = await (await ask("/report")).text();
  for (const text of [
    report,
    ...errors,
    Bun.inspect(up, { depth: 9 }),
    Bun.inspect(source, { depth: 9 }),
    JSON.stringify(up.report()),
  ])
    for (const secret of [BEARER, SECRET_TEXT, ROOM, "api/rpc", "bia@"])
      expect(text.replaceAll(up.url, "")).not.toContain(secret);
  expect(answer).not.toContain(BEARER);
  // Who can ask the local process.
  expect((await page(new Request("http://localhost:1/report"))).status).toBe(
    401,
  );
  expect(
    (
      await post(
        { t: "list", after: 0, before: null, whole: [], limit: 5 },
        { origin: "http://example.test" },
      )
    ).status,
  ).toBe(403);
  expect(
    (await ask("/report", { headers: { host: "example.test" } })).status,
  ).toBe(403);
  expect(
    (await post({ t: "room.command", key: "c1/main", limit: 1 })).status,
  ).toBe(400);
  expect((await ask("/api/me")).status).toBe(404);
  for (const spy of logs) {
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  }
});
