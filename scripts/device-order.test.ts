// What this device's own state says at the moment that somebody is called: the lock (Face ID), the queue of the push
// notifications, and the count of the account page, which stays silent behind the lock. The same steps, in the same
// order, passed when these were Svelte stores.
//   bun test scripts/device-order.test.ts
import { afterEach, expect, mock, test } from "bun:test";
import { browserDeviceLock } from "../web/features/account/device";
import { settingsUsage } from "../web/features/account/page/usage";
import type { PushApi } from "../web/features/notifications/api";
import { createPushReconciler } from "../web/features/notifications/reconcile";
import { tour } from "../web/features/onboarding/tour";
import { watch, type Reading } from "../web/lib/cell.svelte";

const now = <T>(state: Reading<T>) => state.peek();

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
const real = {
  document: globalThis.document,
  window: globalThis.window,
  IntersectionObserver: globalThis.IntersectionObserver,
  fetch: globalThis.fetch,
  matchMedia: globalThis.matchMedia,
  MutationObserver: globalThis.MutationObserver,
  Element: globalThis.Element,
  PublicKeyCredential: globalThis.PublicKeyCredential,
  localStorage: globalThis.localStorage,
  setTimeout: globalThis.setTimeout,
  clearTimeout: globalThis.clearTimeout,
};
const realNow = Date.now;
afterEach(() => {
  Object.assign(globalThis, real);
  Date.now = realNow;
  Reflect.deleteProperty(navigator, "credentials");
});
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
  const credentials = { create: ask("create"), get: ask("get") };
  Object.assign(globalThis, {
    localStorage: {
      getItem: () => value,
      setItem: (_key: string, next: string) => void (value = next),
      removeItem: () => void (value = null),
    },
    PublicKeyCredential: class {},
    setTimeout: (run: () => void, ms?: number, ...rest: unknown[]) =>
      ms === 60_000 ? (timer = run) : real.setTimeout(run, ms, ...rest),
    clearTimeout: (which: unknown) =>
      which === timer
        ? void (timer = null)
        : real.clearTimeout(which as Parameters<typeof clearTimeout>[0]),
  });
  Object.defineProperty(navigator, "credentials", {
    configurable: true,
    value: credentials,
  });
  Date.now = () => at;
  const lock = browserDeviceLock();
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
  expect(device([], "AQI=").say()).toEqual([true, true, false, ""]);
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

test("Inbox cube: one set of theme listeners for all the cubes, a new picture per theme, and none after the last", async () => {
  const classes = new Set<string>(),
    painted: string[] = [];
  let watching = 0,
    theme: () => void = () => {};
  const scheme = Object.assign(new EventTarget(), { matches: false });
  const gl = new Proxy(
    {},
    { get: (_, name) => () => (name === "isContextLost" ? false : {}) },
  ) as unknown as WebGLRenderingContext;
  Object.assign(globalThis, {
    document: {
      documentElement: {
        classList: { contains: (name: string) => classes.has(name) },
        dataset: {},
      },
      createElement: () => ({
        getContext: () => gl,
        toDataURL: () => {
          painted.push(classes.has("dark") ? "dark" : "light");
          return `data:${painted.at(-1)}`;
        },
      }),
    },
    matchMedia: () => scheme,
    MutationObserver: class {
      constructor(run: () => void) {
        theme = run;
      }
      observe = () => void watching++;
      disconnect = () => void watching--;
    },
  });
  // `bun test` takes the server's build of "svelte/reactivity", where nobody can subscribe. The app has the browser's.
  void mock.module("svelte/reactivity", () =>
    require("../node_modules/svelte/src/reactivity/index-client.js"),
  );
  const { vibeCube } = await import("../web/features/home/cube");
  const seen: unknown[][] = [[], []];
  const stops = seen.map((list) =>
    watch(
      () => vibeCube.current,
      (picture) => list.push(picture),
    ),
  );
  await settle();
  expect(watching).toBe(1);
  // The same theme again draws nothing again.
  theme();
  await settle();
  classes.add("dark");
  theme();
  await settle();
  const both = ["data:light", "data:dark"];
  expect(seen).toEqual([both, both]);
  expect(painted).toEqual(["light", "dark"]);
  for (const stop of stops) stop();
  await settle();
  expect(watching).toBe(0);
  // The theme changed with no cube on the page: the next one has the right picture.
  classes.delete("dark");
  const late: unknown[] = [];
  const end = watch(
    () => vibeCube.current,
    (picture) => late.push(picture),
  );
  await settle();
  expect(late).toEqual(["data:light"]);
  expect(painted.length).toBe(2);
  end();
  await settle();
  expect(watching).toBe(0);
  // The other files of this run get their own build back.
  void mock.module("svelte/reactivity", () =>
    require("../node_modules/svelte/src/reactivity/index-server.js"),
  );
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
