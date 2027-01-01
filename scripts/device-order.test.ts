// What this device's own state says at the moment that somebody is called: the lock (Face ID), the queue of the push
// notifications, and the count of the account page, which stays silent behind the lock. The same steps, in the same
// order, passed when these were Svelte stores.
//   bun test scripts/device-order.test.ts
import { afterEach, expect, test } from "bun:test";
import { get, type Readable } from "svelte/store";
import { createDeviceLock } from "../web/features/account/device";
import { settingsUsage } from "../web/features/account/page/usage";
import type { PushApi } from "../web/features/notifications/api";
import { createPushReconciler } from "../web/features/notifications/reconcile";
import { tour } from "../web/features/onboarding/tour";

const now = <T>(state: Readable<T>) => get(state);

const settle = async () => {
  for (let i = 0; i < 40; i++) await Promise.resolve();
};
function answers<T>() {
  const open: { yes(value: T): void; no(error: unknown): void }[] = [];
  return {
    ask: () => new Promise<T>((yes, no) => void open.push({ yes, no })),
    async yes(value: T) {
      open.shift()!.yes(value);
      await settle();
    },
    async no(error: unknown) {
      open.shift()!.no(error);
      await settle();
    },
  };
}
const key = () =>
  ({
    type: "public-key",
    rawId: new Uint8Array([1, 2]).buffer,
  }) as unknown as Credential;
/** A lock with a storage, a clock and a Face ID that the test moves. */
function device(log: unknown[] = [], stored: string | null = null) {
  const reply = answers<Credential | null>();
  let value = stored,
    at = 0,
    timer: (() => void) | null = null;
  const say = () => {
    const { enabled, locked, busy, error } = now(lock.state);
    return [enabled, locked, busy, error];
  };
  const ask = (what: string) => () => (log.push([what, ...say()]), reply.ask());
  const lock = createDeviceLock({
    storage: {
      getItem: () => value,
      setItem: (_key, next) => void (value = next),
      removeItem: () => void (value = null),
    },
    credentials: { create: ask("create"), get: ask("get") },
    random: (size) => new Uint8Array(size),
    now: () => at,
    clock: {
      schedule: (run: () => void) => (timer = run),
      cancel: () => void (timer = null),
    },
  });
  return {
    lock,
    reply,
    say,
    away(ms: number) {
      lock.visibility(true);
      at += ms;
      lock.visibility(false);
    },
    late: () => timer?.(),
  };
}

test("lock: busy before the question, then on, locked after a while, and open again", async () => {
  const log: unknown[] = [],
    { lock, reply, say, away, late } = device(log);
  log.push(["new", ...say()]);
  void lock.configure(true, "me", () => true);
  await reply.no(new DOMException("no", "NotAllowedError"));
  log.push(["refused", ...say()]);
  void lock.configure(true, "me", () => true);
  await reply.yes(key());
  log.push(["on", ...say()]);
  away(60_000);
  log.push(["a minute", ...say()]);
  away(6 * 60_000);
  log.push(["six minutes", ...say()]);
  void lock.unlock();
  late();
  log.push(["no answer", ...say()]);
  void lock.unlock();
  await reply.yes(key());
  log.push(["the first answer is late", ...say()]);
  await reply.yes(key());
  log.push(["open", ...say()]);
  await lock.configure(false, "me", () => true);
  log.push(["off", ...say()]);
  expect(device([], "AQI=").say()).toEqual([true, true, false, ""]);
  expect(log).toEqual([
    ["new", false, false, false, ""],
    ["create", false, false, true, ""],
    ["refused", false, false, false, "cancelled"],
    ["create", false, false, true, ""],
    ["on", true, false, false, ""],
    ["a minute", true, false, false, ""],
    ["six minutes", true, true, false, ""],
    ["get", true, true, true, ""],
    ["no answer", true, true, false, "timeout"],
    ["get", true, true, true, ""],
    ["the first answer is late", true, true, true, ""],
    ["open", true, false, false, ""],
    ["off", false, false, false, ""],
  ]);
});

const real = {
  document: globalThis.document,
  window: globalThis.window,
  IntersectionObserver: globalThis.IntersectionObserver,
  fetch: globalThis.fetch,
  Element: globalThis.Element,
};
afterEach(() => void Object.assign(globalThis, real));

test("account page: nothing is observed or counted behind the lock, and it starts again when it opens", async () => {
  const counted: string[] = [];
  const watched = new Set<unknown>();
  Object.assign(globalThis, {
    document: Object.assign(new EventTarget(), { hidden: false }),
    window: globalThis,
    Element: class {},
    IntersectionObserver: class {
      observe = (one: unknown) => void watched.add(one);
      unobserve = (one: unknown) => void watched.delete(one);
      disconnect = () => watched.clear();
      takeRecords = () => [];
    },
    fetch: (_url: unknown, init: RequestInit) => {
      counted.push(String(init.body));
      return Promise.resolve(Response.json({ ok: true }));
    },
  });
  const { lock, reply, away } = device([], "AQI=");
  const node = Object.assign(new EventTarget(), {
    querySelector: (name: string) => ({ name }),
  }) as unknown as HTMLElement;
  const { destroy } = settingsUsage(lock.state, () => true)(node, {} as never)!;
  const told = async () => {
    await settle();
    await new Promise((done) => setTimeout(done));
    return [watched.size, counted.length];
  };
  expect(await told()).toEqual([0, 0]);
  void lock.unlock();
  await reply.yes(key());
  expect(await told()).toEqual([3, 1]);
  away(6 * 60_000);
  expect(await told()).toEqual([0, 1]);
  void lock.unlock();
  await reply.yes(key());
  expect(await told()).toEqual([3, 1]);
  destroy();
  away(6 * 60_000);
  void lock.unlock();
  await reply.yes(key());
  expect(await told()).toEqual([0, 1]);
});

test("push: working before each request, one queue, and the last wish wins", async () => {
  const log: unknown[] = [],
    asked = answers<string | null>(),
    sent = answers<void>();
  const subscription = {
    endpoint: "e",
    unsubscribe: async () => (log.push(["local off", status()]), true),
    toJSON: () => ({ endpoint: "e", keys: { p256dh: "p", auth: "a" } }),
  };
  let held: typeof subscription | null = null;
  const status = () => now(push.state).status;
  const push = createPushReconciler(
    {
      key: () => (log.push(["key", status()]), asked.ask()),
      subscribe: () => (log.push(["subscribe", status()]), sent.ask()),
      unsubscribe: async () => void log.push(["unsubscribe", status()]),
    } as unknown as PushApi,
    {
      get: async () => held,
      subscribe: async () => (held = subscription),
    },
  );
  log.push(["new", status()]);
  const first = push.set("me", true);
  log.push(["set", status()]);
  await settle();
  await asked.yes(null);
  await first;
  log.push(["no key", now(push.state)]);
  const second = push.retry();
  await settle();
  await asked.yes("k");
  await sent.no(new Error("no"));
  await second;
  log.push(["failed", now(push.state)]);
  const third = push.retry();
  await settle();
  await asked.yes("k");
  void push.set("me", false);
  await sent.yes();
  await third;
  log.push(["off", now(push.state)]);
  const end = await push.beforeLogout();
  log.push(["end", end, status()]);
  push.dispose();
  expect(log).toEqual([
    ["new", "idle"],
    ["set", "working"],
    ["key", "working"],
    ["no key", { status: "unavailable", error: "no-key" }],
    ["key", "working"],
    ["subscribe", "working"],
    ["failed", { status: "failed", error: "no" }],
    ["key", "working"],
    ["subscribe", "working"],
    ["unsubscribe", "working"],
    ["local off", "working"],
    ["off", { status: "off", error: "" }],
    ["local off", "working"],
    ["unsubscribe", "working"],
    ["local off", "working"],
    ["end", { local: true, settled: true, confirmed: true }, "off"],
  ]);
});

test("tour: it starts at the first stop, and a stop after the end changes nothing", () => {
  const at = () => now(tour.state);
  expect(at()).toEqual({ stop: null, run: 0 });
  tour.go(2);
  expect(at()).toEqual({ stop: null, run: 0 });
  tour.start();
  tour.go(2);
  expect(at()).toEqual({ stop: 2, run: 1 });
  tour.stop();
  tour.start();
  expect(at()).toEqual({ stop: 0, run: 2 });
  tour.stop();
});
