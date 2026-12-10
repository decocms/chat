// Channel bots, retries, auto-pause and rotation (src/channelOut.ts, src/channelBot.ts): the real Book over in-memory SQLite,
// `fetch` replaced by a recorder, and a clock the test moves. The retry rows live in the Book's own storage (bot_q, bot_fail).
import { afterAll, afterEach, expect, test } from "bun:test";
import { fixture, install, person, room, seats } from "./channel-bot-fixture";
const { MAX_ATTEMPTS, PAUSE_AFTER, RETRY_DELAYS_MS, retryDue, verifyEvent } =
  await import("../src/channelOut");

type Call = { url: string; init: RequestInit };
const real = globalThis.fetch;
let calls: Call[] = [];
let endpoint: (c: Call) => Response = () => new Response("ok");
globalThis.fetch = (async (
  input: RequestInfo | URL,
  init: RequestInit = {},
) => {
  const url = String(input);
  if (url.startsWith("https://cloudflare-dns.com/dns-query")) {
    const type = new URL(url).searchParams.get("type");
    return Response.json({
      Answer: type === "A" ? [{ type: 1, data: "93.184.216.34" }] : [],
    });
  }
  const call = { url, init };
  calls.push(call);
  return endpoint(call);
}) as typeof fetch;
afterEach(() => {
  calls = [];
  endpoint = () => new Response("ok");
});
afterAll(() => {
  globalThis.fetch = real;
});
const settle = () => new Promise((r) => setTimeout(r, 60));
const header = (c: Call, k: string) => new Headers(c.init.headers).get(k);
const fail500 = () => new Response("down", { status: 500 });

/** A room with one bot "slack". `tick(ms)` moves the clock and runs the retries that are due. */
const ready = async () => {
  const f = fixture();
  const b = await install(f);
  const wakes: number[] = [];
  f.book.wakeAt = async (t: number) => void wakes.push(t);
  let offset = 0;
  const now = () => Date.now() + offset;
  const deps = {
    fetch: (u: string, i?: RequestInit) => globalThis.fetch(u, i),
    resolve: async () => ["93.184.216.34"],
    now,
    id: () => crypto.randomUUID(),
  };
  const sql = (f.book as any).sql;
  const q = { sql, wakeAt: async (t: number) => void wakes.push(t) };
  const say = async (text = "@slack olha o deploy") => {
    f.book.addMessage("main", person, text, {});
    await settle();
  };
  const tick = async (ms: number) => {
    offset += ms;
    await retryDue(f.env as never, room, q, deps);
  };
  const rows = (t: "bot_q" | "bot_fail") =>
    f.store.query(`SELECT * FROM ${t}`).all() as Record<string, any>[];
  return { f, b, say, tick, rows, wakes, now };
};

test("a 5xx is tried again on the alarm: the same delivery id and body, a new timestamp and signature, and a success clears the count", async () => {
  const { b, say, tick, rows, wakes } = await ready();
  endpoint = fail500;
  await say();
  expect(calls).toHaveLength(1);
  const q = rows("bot_q");
  expect(q).toHaveLength(1);
  expect(q[0]).toMatchObject({ attempt: 2, bot: b.id });
  expect(wakes).toContain(q[0]!.due); // the Book's alarm is set for it
  expect(rows("bot_fail")[0]!.n).toBe(1);
  await tick(RETRY_DELAYS_MS[0]! - 2000); // not yet
  expect(calls).toHaveLength(1);
  endpoint = () => new Response("ok");
  await tick(3000 + 1000);
  expect(calls).toHaveLength(2);
  const [a, c] = calls;
  expect(header(c!, "x-deco-delivery-id")).toBe(
    header(a!, "x-deco-delivery-id")!,
  );
  expect(String(c!.init.body)).toBe(String(a!.init.body));
  expect(header(c!, "x-deco-timestamp")).not.toBe(
    header(a!, "x-deco-timestamp")!,
  );
  expect(header(c!, "x-deco-signature")).not.toBe(
    header(a!, "x-deco-signature")!,
  );
  const ts = header(c!, "x-deco-timestamp")!;
  expect(
    await verifyEvent(
      b.signing_secret!,
      ts,
      String(c!.init.body),
      header(c!, "x-deco-signature")!,
      Number(ts) * 1000,
    ),
  ).toBe(true);
  expect(rows("bot_q")).toEqual([]);
  expect(rows("bot_fail")).toEqual([]);
});

test("the backoff is 10 s, 1 min, 10 min; after the last attempt the event is dropped", async () => {
  const { say, tick, rows } = await ready();
  endpoint = fail500;
  await say();
  const dues = [rows("bot_q")[0]!.due as number];
  for (let i = 0; i < RETRY_DELAYS_MS.length; i++) {
    await tick(RETRY_DELAYS_MS[i]! + 1000);
    expect(calls).toHaveLength(i + 2);
    if (rows("bot_q")[0]) dues.push(rows("bot_q")[0]!.due as number);
  }
  expect(calls).toHaveLength(MAX_ATTEMPTS);
  expect(rows("bot_q")).toEqual([]);
  await tick(3_600_000);
  expect(calls).toHaveLength(MAX_ATTEMPTS); // nothing more
  expect(new Set(calls.map((c) => header(c, "x-deco-delivery-id"))).size).toBe(
    1,
  );
});

test("what cannot get better is not tried again: a 4xx, a redirect, a name that resolves to a private address", async () => {
  for (const status of [400, 401, 404, 410, 301, 307]) {
    const { say, rows } = await ready();
    endpoint = () => new Response(null, { status });
    calls = [];
    await say();
    expect(calls).toHaveLength(1);
    expect(rows("bot_q")).toEqual([]);
    expect(rows("bot_fail")[0]!.n).toBe(1); // but it counts for the pause
  }
  for (const status of [408, 425, 429, 502, 503]) {
    const { say, rows } = await ready();
    endpoint = () => new Response(null, { status });
    await say();
    expect(rows("bot_q")).toHaveLength(1);
  }
});

test("a network error is tried again", async () => {
  const { say, rows } = await ready();
  endpoint = () => {
    throw new Error("connection reset");
  };
  await say();
  expect(rows("bot_q")).toHaveLength(1);
});

test("auto-pause: PAUSE_AFTER failed attempts in a row switch the seat off, drop the waiting retries and stop every event (no storm)", async () => {
  const { f, b, say, tick, rows } = await ready();
  endpoint = fail500;
  // Event 1 uses 4 attempts, event 2 the next 4: the 8th failure pauses.
  await say("@slack um");
  for (const d of RETRY_DELAYS_MS) await tick(d + 1000);
  expect(rows("bot_fail")[0]!.n).toBe(MAX_ATTEMPTS);
  expect(seats(f)[0]!.on_).toBe(1);
  await say("@slack dois");
  for (const d of RETRY_DELAYS_MS) await tick(d + 1000);
  expect(PAUSE_AFTER).toBe(2 * MAX_ATTEMPTS);
  expect(seats(f)[0]).toMatchObject({ on_: 0 });
  const off = f.d1.query(`SELECT off_reason FROM room_agents`).get() as {
    off_reason: string;
  };
  expect(off.off_reason).toBe("channel_failing");
  expect(rows("bot_q")).toEqual([]);
  const sent = calls.length;
  expect(sent).toBe(PAUSE_AFTER);
  // The management list says paused; nothing more goes out, for any line, and no alarm leaves anything to run.
  const l = await f.ops.list(room);
  expect(l.bots[0]).toMatchObject({ id: b.id, status: "paused" });
  await say("@slack tres");
  await say("@slack quatro");
  await tick(3_600_000);
  expect(calls).toHaveLength(sent);
});

test("a success resets the count: failures that are not in a row never pause", async () => {
  const { f, say, rows } = await ready();
  for (let i = 0; i < 3 * PAUSE_AFTER; i++) {
    endpoint =
      i % (PAUSE_AFTER - 1) === PAUSE_AFTER - 2
        ? () => new Response("ok")
        : () => new Response(null, { status: 400 });
    await say(`@slack n${i}`);
  }
  expect(seats(f)[0]!.on_).toBe(1);
  expect(rows("bot_fail").every((r) => r.n < PAUSE_AFTER)).toBe(true);
});

test("a retry of a bot that was uninstalled or paused meanwhile is dropped, not sent", async () => {
  const { f, b, say, tick, rows } = await ready();
  endpoint = fail500;
  await say();
  expect(rows("bot_q")).toHaveLength(1);
  await f.ops.uninstall(room, b.id);
  await tick(RETRY_DELAYS_MS[0]! + 1000);
  expect(calls).toHaveLength(1);
  expect(rows("bot_q")).toEqual([]);
});

/** A paused bot: 8 failures. */
const paused = async () => {
  const r = await ready();
  endpoint = () => new Response(null, { status: 400 });
  for (let i = 0; i < PAUSE_AFTER; i++) await r.say(`@slack x${i}`);
  expect(seats(r.f)[0]!.on_).toBe(0);
  calls = [];
  return r;
};

test("resume: switches the seat on, zeroes the count, and events flow again", async () => {
  const { f, b, say, rows } = await paused();
  const r = await f.ops.resume(room, b.id);
  expect(r).toMatchObject({ id: b.id, status: "active" });
  expect(seats(f)[0]!.on_).toBe(1);
  expect(rows("bot_fail")).toEqual([]);
  endpoint = () => new Response("ok");
  await say("@slack voltou");
  expect(calls).toHaveLength(1);
  expect((await f.ops.list(room)).bots[0]!.status).toBe("active");
  expect(await f.ops.resume(room, "0".repeat(16))).toMatchObject({
    status: 404,
  });
});

test("test event: a 2xx resumes a paused bot; a failure leaves it paused, says why, and queues no retry", async () => {
  const { f, b, rows } = await paused();
  endpoint = fail500;
  const bad = await f.ops.test(room, b.id);
  expect(bad).toMatchObject({
    ok: false,
    status: 500,
    why: "status",
    bot: { status: "paused" },
  });
  expect(calls).toHaveLength(1);
  expect(JSON.parse(String(calls[0]!.init.body))).toMatchObject({
    type: "test",
    room,
  });
  expect(rows("bot_q")).toEqual([]);
  expect(seats(f)[0]!.on_).toBe(0);
  endpoint = () => new Response("ok");
  const good = await f.ops.test(room, b.id);
  expect(good).toMatchObject({ ok: true, bot: { status: "active" } });
  expect(seats(f)[0]!.on_).toBe(1);
  expect(rows("bot_fail")).toEqual([]);
  f.limit(false);
  expect(await f.ops.test(room, b.id)).toMatchObject({ status: 429 });
});

test("rotate token: the old token stops at once, the new one is shown once, only its hash is kept, and the bot stays where it was", async () => {
  const f = fixture();
  const b = await install(f);
  const ok = await f.post(
    `/bot/${b.id}/rooms/${room}/post`,
    { text: "oi" },
    b.token,
  );
  expect(ok.status).toBe(200);
  const r = await f.ops.rotateToken(room, b.id);
  if ("error" in r) throw Error(r.error);
  expect(r.token).toMatch(/^[\w-]{43}$/);
  expect(r.token).not.toBe(b.token);
  expect("signing_secret" in r && r.signing_secret).toBeFalsy();
  expect(
    (
      await f.post(
        `/bot/${b.id}/rooms/${room}/post`,
        { text: "velho" },
        b.token,
      )
    ).status,
  ).toBe(404);
  expect(
    (await f.post(`/bot/${b.id}/rooms/${room}/post`, { text: "novo" }, r.token))
      .status,
  ).toBe(200);
  const stored = f.kv.get(`bot:${b.id}`)!;
  expect(stored).not.toContain(r.token!);
  expect(stored).not.toContain(b.signing_secret!);
  expect(JSON.parse(stored).gen).toBe(2);
  expect(JSON.stringify(await f.ops.list(room))).not.toContain(r.token!);
  expect(await f.ops.rotateToken(room, "0".repeat(16))).toMatchObject({
    status: 404,
  });
  expect(await f.ops.rotateToken("zzzzzz", b.id)).toMatchObject({
    status: 404,
  }); // a room where it has no seat
});

test("rotate secret: the next event, and a retry already waiting, are signed with the new secret; the old one no longer verifies", async () => {
  const { f, b, say, tick } = await ready();
  endpoint = fail500;
  await say();
  const first = calls[0]!;
  const r = await f.ops.rotateSecret(room, b.id);
  if ("error" in r) throw Error(r.error);
  expect(r.signing_secret).toMatch(/^[\w-]{43}$/);
  expect(r.signing_secret).not.toBe(b.signing_secret);
  expect("token" in r && r.token).toBeFalsy();
  expect(f.kv.get(`bot:${b.id}`)).not.toContain(r.signing_secret!);
  endpoint = () => new Response("ok");
  await tick(RETRY_DELAYS_MS[0]! + 1000);
  const retry = calls[1]!;
  const ts = header(retry, "x-deco-timestamp")!;
  const sig = header(retry, "x-deco-signature")!;
  const body = String(retry.init.body);
  expect(header(retry, "x-deco-delivery-id")).toBe(
    header(first, "x-deco-delivery-id")!,
  );
  expect(
    await verifyEvent(r.signing_secret!, ts, body, sig, Number(ts) * 1000),
  ).toBe(true);
  expect(
    await verifyEvent(b.signing_secret!, ts, body, sig, Number(ts) * 1000),
  ).toBe(false);
  // The token is the same one.
  expect(
    (await f.post(`/bot/${b.id}/rooms/${room}/post`, { text: "oi" }, b.token))
      .status,
  ).toBe(200);
});
