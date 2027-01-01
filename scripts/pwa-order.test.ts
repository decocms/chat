// This device's notifications, sound and install (web/features/pwa/service.ts): what its state says at the moment that
// it asks the browser or the server. The same steps, in the same order, passed when its state was a Svelte store.
//   bun test scripts/pwa-order.test.ts
import { afterEach, expect, test } from "bun:test";
import { get } from "svelte/store";
import type { Message, Room } from "../shared/room";
import { createPwaService, type PwaService } from "../web/features/pwa/service";

const now = (service: PwaService) => get(service.state);

const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((done) => setImmediate(done));
};
const names = [
  "window",
  "document",
  "location",
  "localStorage",
  "sessionStorage",
  "matchMedia",
  "Notification",
  "AudioContext",
  "fetch",
] as const;
const real = names.map(
  (name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const,
);
const onNavigator = ["serviceWorker", "locks", "userAgent", "maxTouchPoints"];
afterEach(() => {
  for (const [name, was] of real)
    if (was) Object.defineProperty(globalThis, name, was);
    else Reflect.deleteProperty(globalThis, name);
  for (const name of onNavigator) Reflect.deleteProperty(navigator, name);
});
const put = (on: object, values: Record<string, unknown>) => {
  for (const [name, value] of Object.entries(values))
    Object.defineProperty(on, name, {
      value,
      configurable: true,
      writable: true,
    });
};

/** The push service of the browser. One for all the tests: the app keeps its worker for the life of the page. */
const push = { endpoint: null as string | null, call: (_what: string) => {} };
const subscription = {
  get endpoint() {
    return push.endpoint;
  },
  options: {},
  toJSON: () => ({
    endpoint: push.endpoint,
    keys: { p256dh: "p", auth: "a" },
  }),
  async unsubscribe() {
    push.call("unsubscribes");
    push.endpoint = null;
    return true;
  },
};
const worker = {
  scope: "https://x.test/",
  update: async () => {},
  pushManager: {
    getSubscription: async () => (push.endpoint ? subscription : null),
    async subscribe() {
      push.call("subscribes");
      push.endpoint = "https://push.test/1";
      return subscription;
    },
  },
};

/** A computer's browser that never chose, with a push service and a server that answer. */
function device() {
  const log: string[] = [],
    stored = new Map<string, string>(),
    shown: { title: string; click(): void }[] = [];
  let permission = "default",
    answer = "granted",
    tested = 1;
  const say = () => {
    const v = now(service);
    return [
      v.permission,
      v.notifications ? "on" : "off",
      v.sound ? "sound" : "silent",
      v.asked ? "asked" : "-",
      v.enabling ? "enabling" : "-",
      v.canInstall ? "can install" : "-",
      v.installBusy ? "installing" : "-",
      v.standalone ? "app" : "web",
      v.error || "-",
    ].join(" ");
  };
  const call = (what: string) => log.push(`${what} < ${say()}`);
  Object.assign(push, { endpoint: null, call });
  const page = new EventTarget(),
    doc = Object.assign(new EventTarget(), { hidden: false });
  const storage = {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  };
  class Shown {
    static get permission() {
      return permission;
    }
    static async requestPermission() {
      call("the browser asks");
      return (permission = answer);
    }
    onclick: (() => void) | null = null;
    constructor(title: string) {
      call(`shows ${title}`);
      shown.push({ title, click: () => this.onclick?.() });
    }
    close() {}
  }
  put(globalThis, {
    window: Object.assign(page, {
      Notification: Shown,
      PushManager: class {},
      focus: () => call("the window comes up"),
    }),
    document: doc,
    location: new URL("https://x.test/"),
    localStorage: storage,
    sessionStorage: { getItem: () => null, setItem() {} },
    matchMedia: () => Object.assign(new EventTarget(), { matches: false }),
    Notification: Shown,
    AudioContext: class {
      currentTime = 0;
      destination = {};
      resume = async () => {};
      close = async () => {};
      createGain = () => ({
        connect() {},
        gain: {
          setValueAtTime() {},
          linearRampToValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
      });
      createOscillator = () => ({
        frequency: {},
        connect() {},
        stop() {},
        start: (at: number) => at || call("chimes"),
      });
    },
    fetch: async (input: RequestInfo | URL) => {
      const path = new URL(
        input instanceof Request ? input.url : String(input),
        "https://x.test",
      ).pathname;
      call(path);
      return Response.json(
        path.endsWith("/key")
          ? { key: "AAAA", fcm: false }
          : path.endsWith("/test")
            ? { ok: true, sent: tested }
            : { ok: true },
      );
    },
  });
  put(navigator, {
    userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/140",
    maxTouchPoints: 0,
    locks: undefined,
    serviceWorker: {
      getRegistration: async () => worker,
      ready: Promise.resolve(worker),
    },
  });
  const service: PwaService = createPwaService();
  return {
    service,
    page,
    doc,
    shown,
    stored,
    say,
    took: () => log.splice(0),
    answers: (next: string) => void (answer = next),
    sends: (count: number) => void (tested = count),
  };
}

test("the first send asks one time, then this device subscribes and gets a test", async () => {
  const w = device();
  w.service.account("me@x.test");
  await settle();
  expect(w.took()).toMatchInlineSnapshot(`[]`);
  w.service.offerOnSend();
  w.service.offerOnSend();
  expect(w.say()).toMatchInlineSnapshot(
    `"default off sound asked enabling - - web -"`,
  );
  await settle();
  expect(w.took()).toMatchInlineSnapshot(`
    [
      "the browser asks < default off sound asked enabling - - web -",
      "/api/push/key < granted on sound asked enabling - - web -",
      "subscribes < granted on sound asked enabling - - web -",
      "/api/push/subscribe < granted on sound asked enabling - - web -",
      "/api/push/test < granted on sound asked enabling - - web -",
    ]
  `);
  expect(w.say()).toMatchInlineSnapshot(`"granted on sound asked - - - web -"`);
  // No test arrives: the switch stays on and says that it failed. "Try again" takes it away.
  w.sends(0);
  w.service.retry();
  await settle();
  expect(w.say()).toMatchInlineSnapshot(
    `"granted on sound asked - - - web enable"`,
  );
  w.sends(1);
  w.service.retry();
  await settle();
  expect(w.say()).toMatchInlineSnapshot(`"granted on sound asked - - - web -"`);
  w.took();
  // Off in the middle of a turn-on: off stays.
  void w.service.setNotifications(true);
  void w.service.setNotifications(false);
  expect(w.say()).toMatchInlineSnapshot(
    `"granted off sound asked - - - web -"`,
  );
  await settle();
  expect(w.say()).toMatchInlineSnapshot(
    `"granted off sound asked - - - web -"`,
  );
  w.service.dispose();
});

test("you say no to the browser, and another tab changes the switches", async () => {
  const w = device();
  w.service.account("me@x.test");
  await settle();
  w.took();
  w.answers("denied");
  await w.service.setNotifications(true);
  expect(w.took()).toMatchInlineSnapshot(`
    [
      "the browser asks < default off sound - enabling - - web -",
    ]
  `);
  expect(w.say()).toMatchInlineSnapshot(`"denied off sound - - - - web -"`);
  w.stored.set("vb.sound", "");
  w.page.dispatchEvent(Object.assign(new Event("storage"), { key: "other" }));
  expect(now(w.service).sound).toBe(true);
  w.page.dispatchEvent(
    Object.assign(new Event("storage"), { key: "vb.sound" }),
  );
  expect(now(w.service).sound).toBe(false);
  w.service.dispose();
});

test("install: the browser's question one time, and what came of it", async () => {
  const w = device();
  const offer = (outcome: string) => {
    const event = Object.assign(new Event("beforeinstallprompt"), {
      prompt: async () => void w.page.dispatchEvent(new Event("prompted")),
      userChoice: Promise.resolve({ outcome }),
    });
    w.page.dispatchEvent(event);
  };
  const said: string[] = [];
  w.page.addEventListener("prompted", () => said.push(w.say()));
  offer("dismissed");
  said.push(w.say());
  void w.service.install();
  void w.service.install();
  await settle();
  said.push(w.say());
  // Nothing to ask the browser any more: the button shows the steps.
  await w.service.install();
  expect(now(w.service).steps).toBe(true);
  offer("what");
  await w.service.install();
  said.push(w.say());
  offer("accepted");
  await w.service.install();
  said.push(w.say());
  expect(said).toMatchInlineSnapshot(`
    [
      "default off sound - - can install - web -",
      "default off sound - - - installing web -",
      "default off sound - - - - web -",
      "default off sound - - - installing web -",
      "default off sound - - - - web install",
      "default off sound - - - installing web -",
      "default off sound - - - - app -",
    ]
  `);
  w.service.dispose();
});

test("a message: the sound in the page, the notification when the page is out of sight", async () => {
  const w = device();
  w.service.account("me@x.test");
  await w.service.setNotifications(true);
  w.service.setSound(true);
  w.took();
  const room = { id: "r", me: "me@x.test", members: [] } as unknown as Room,
    opened: number[] = [];
  const message = (id: number) =>
    ({
      id,
      text: "oi",
      thread: "main",
      author: "ana@x.test",
    }) as unknown as Message;
  const arrives = (id: number) =>
    w.service.notify(
      message(id),
      room,
      "main",
      () => null,
      () => "Ana",
      (one) => opened.push(one.id),
      { chime: true },
    );
  arrives(1);
  arrives(1);
  w.doc.hidden = true;
  arrives(2);
  w.service.setSound(false);
  arrives(3);
  void w.service.setNotifications(false);
  arrives(4);
  w.shown[0]!.click();
  expect(opened).toEqual([2]);
  expect(w.took().filter((one) => !one.startsWith("/"))).toMatchInlineSnapshot(`
    [
      "chimes < granted on sound - - - - web -",
      "chimes < granted on sound - - - - web -",
      "shows Ana < granted on sound - - - - web -",
      "shows Ana < granted on silent - - - - web -",
      "the window comes up < granted off silent asked - - - web -",
    ]
  `);
  await settle();
  w.service.dispose();
});
