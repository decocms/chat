// The read-only adapter against a fake server. The fake runs the real endpoint code (src/contentRpc.ts) with the CLI
// grant's rule, over invented messages. No network, no real account.
import { expect, spyOn, test } from "bun:test";
import {
  BEARER,
  fakeServer,
  NOT_MINE,
  ORIGIN,
  OTHER,
  ROOM,
  SECRET_TEXT,
  type Fake,
} from "./fake";
import { ContentMethods } from "../../../shared/contentRpc";
import type { Message } from "../../../shared/room";
import { createCore, DEFAULTS } from "../core/core";
import type { Config, Effect, Input } from "../core/types";
import { createDb } from "../sim/db";
import {
  ALLOWED,
  createReadOnlyFetch,
  createThreadSource,
  Refused,
} from "./read-only";
import { createPageHandler } from "./page-handler";
import { createTodaySource } from "./today-reads";
import type { Labels } from "./labels";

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

/** Short names that a test can read. */
const labels: Labels = {
  room: (room) => (room === ROOM ? "c1" : room === OTHER ? "c2" : "c3"),
  thread: (_room, thread) => thread,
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
    labels,
    1000,
  );
  const key = `${labels.room(NOT_MINE)}/main`;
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
  expect(list).toMatchObject({ t: "list", rooms: [labels.room(ROOM)] });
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
    labels,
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

test("the page before a message, with the cursor of the window and without one", async () => {
  const fake = fakeServer();
  for (let i = 0; i < 250; i++) fake.post(ROOM, "main");
  const up = connect(fake);
  const source = createThreadSource(
    up,
    [{ room: ROOM, thread: "main" }],
    labels,
    1000,
  );
  const ask = async (before: number, cursor?: string) => {
    const page = await source.answer({
      t: "page",
      key: "c1/main",
      before,
      limit: 50,
      ...(cursor ? { cursor } : {}),
    });
    if (page.t !== "page") throw new Error(page.t);
    return page;
  };
  const window = await source.answer({
    t: "window",
    key: "c1/main",
    since: 0,
    limit: 60,
  });
  let { cursor } = window as { cursor?: string };
  for (const before of [191, 141, 91]) {
    const requests = up.report().requests;
    const page = await ask(before, cursor);
    expect(page.messages.map((m) => m.id)).toEqual(
      Array.from({ length: 50 }, (_, i) => before - 50 + i),
    );
    expect(page.more).toBe(true);
    expect(up.report().requests).toBe(requests + 1);
    cursor = page.cursor;
  }
  const last = await ask(41, cursor);
  expect(last.messages.map((m) => m.id)).toEqual(
    Array.from({ length: 40 }, (_, i) => i + 1),
  );
  expect(last).toMatchObject({ more: false });
  expect((await ask(1, last.cursor)).messages).toEqual([]);
  // Without a cursor, or with one that is not of this thread: no hole, and never a false end.
  for (const cursor of [undefined, "bm90IGEgY3Vyc29y"])
    for (const before of [191, 101, 51]) {
      const page = await ask(before, cursor);
      const ids = page.messages.map((m) => m.id);
      const n = ids.length;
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
    labels,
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
  const source = createThreadSource(
    up,
    [{ room: ROOM, thread: "main" }],
    labels,
    1000,
  );
  const pageKey = "k".repeat(32);
  const page = createPageHandler({
    host: "localhost:1",
    pageKey,
    novo: { source, upstream: up },
    hoje: { source: createTodaySource(up, chosen, labels), upstream: up },
    config: {
      keys: ["c1/main"],
      replica: "a",
      sameWindow: "own",
      confirmMs: 1,
      fake: true,
    },
  });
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
    ask("/novo", { method: "POST", body: JSON.stringify(body), headers });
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

// The two findings of the review of 7d44bf72.
const chosen = [
  { room: ROOM, thread: "main" },
  { room: OTHER, thread: "main" },
];
const listAll = (source: ReturnType<typeof createThreadSource>) =>
  source.answer({ t: "list", after: 0, before: null, whole: [], limit: 50 });

test("P1: a quiet room that was lost is not in the list, though its log says nothing", async () => {
  const fake = fakeServer();
  fake.post(ROOM, "main");
  const source = createThreadSource(connect(fake), chosen, labels, 1000);
  expect(await listAll(source)).toMatchObject({ rooms: ["c1", "c2"] });
  fake.members.delete(ROOM);
  expect(await listAll(source)).toMatchObject({ rooms: ["c2"] });
  // Given back: only the server's answer brings it back.
  fake.members.add(ROOM);
  expect(await listAll(source)).toMatchObject({ rooms: ["c1", "c2"] });
});

test("P1: an ended credential, a refused room and no network are three answers", async () => {
  const fake = fakeServer();
  fake.post(ROOM, "main");
  const source = createThreadSource(connect(fake), chosen, labels, 1000);
  const window = () =>
    source.answer({ t: "window", key: "c1/main", since: 0, limit: 60 });
  await listAll(source);
  fake.fail(1);
  expect(await window()).toEqual({ t: "fail", reason: "network" });
  fake.fail(1);
  expect(await listAll(source)).toEqual({ t: "fail", reason: "network" });
  fake.expire();
  expect(await window()).toEqual({ t: "fail", reason: "credential" });
  expect(await listAll(source)).toEqual({ t: "fail", reason: "credential" });
  fake.renew();
  fake.members.delete(ROOM);
  expect(await window()).toEqual({ t: "fail", reason: "forbidden" });
});

test("P2: a search that stops at its limit is partial, and goes on from there", async () => {
  const fake = fakeServer();
  for (let i = 0; i < 1300; i++) fake.post(ROOM, "main");
  const source = createThreadSource(connect(fake), chosen, labels, 1000);
  let cursor: string | undefined;
  for (let i = 0; ; i++) {
    const page = await source.answer({
      t: "page",
      key: "c1/main",
      before: 120,
      limit: 50,
      ...(cursor ? { cursor } : {}),
    });
    if (page.t !== "page") throw new Error(page.t);
    expect(page.more).toBe(true);
    if (page.messages.length) {
      expect(page.messages.at(-1)!.id).toBe(119);
      expect(i).toBe(1);
      break;
    }
    expect(page.partial).toBe(true);
    cursor = page.cursor!;
    expect(i).toBeLessThan(3);
  }
});

test("P2: the message of reference went to another thread, at the edge of two pages", async () => {
  const fake = fakeServer();
  for (let i = 0; i < 301; i++) fake.post(ROOM, "main");
  // Pages of 100 from 301: 202 to 301. Without 201, the next one is 101 to 200.
  fake.moveSilently(ROOM, 201, "t9");
  const source = createThreadSource(connect(fake), chosen, labels, 1000);
  const page = await source.answer({
    t: "page",
    key: "c1/main",
    before: 201,
    limit: 50,
  });
  expect(page).toMatchObject({ t: "page", more: true });
  expect((page as { messages: Message[] }).messages.at(-1)?.id).toBe(200);
});
