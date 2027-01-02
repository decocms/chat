// What the app's frame (AppShell) does by itself, in which order, and how often: the account that arrives, the landing
// on a computer, the welcome of a new person, the phone's kept home, the settings, the end. The script runs with fake
// services, and writes down each call. Written against the one big component, before its parts moved.
//   bun test scripts/app-shell-effects.test.ts
import { afterEach, beforeAll, beforeEach, expect, test } from "bun:test";
import { component } from "./component-script";

const ANA = "ana@example.test",
  SMART = `si${"0".repeat(20)}`,
  DM = `dm${"1".repeat(20)}`;
const room = (id: string, more: object = {}) => ({
  id,
  title: id,
  members: ANA,
  read_id: 0,
  last_human_id: 0,
  last_agent_id: 0,
  created_at: 1,
  ...more,
});
const account = (more: object = {}) => ({
  email: ANA,
  name: "Ana",
  books: [room("one"), room("two"), room(DM, { dm: 1 })],
  waits: [],
  friends: [],
  requests: [],
  invites: [],
  counts: {},
  ...more,
});
/** The facts of an account: `red` conversations are unread for you. */
const facts = (red = 0) => ({
  rooms: new Map([["one", { ...room("one") }]]),
  folders: [],
  conversations: new Map(
    Array.from({ length: red }, (_, i) => [
      `one/t${i}`,
      {
        room: "one",
        thread: `t${i}`,
        red: 1,
        mention: false,
        bold: true,
        readId: 0,
        lastId: 1,
        at: i,
        asks: [],
        done: false,
        dismissed: false,
        head: null,
      },
    ]),
  ),
});
const home = { kind: "home" } as const;
const inRoom = (roomId: string, more: object = {}) => ({
  kind: "room",
  target: { roomId, ...more },
});

/** Timers that a test moves on by itself. */
let clock: { now: number; waiting: Map<number, { at: number; run(): void }> };
let log: string[];
const real = {
  setTimeout: globalThis.setTimeout,
  clearTimeout: globalThis.clearTimeout,
  now: Date.now,
  fetch: globalThis.fetch,
};
/** What was there before the page's globals, to put back. */
let before: [string, PropertyDescriptor | undefined][];
const turn = () => new Promise((done) => real.setTimeout(done, 1));
/** The log since the last look. */
const seen = () => log.splice(0);

function page(options: { phone?: boolean; search?: string; kept?: object }) {
  const kept = new Map<string, string>(
    Object.entries({ [`vb:smart-inbox:${ANA}`]: SMART, ...options.kept }),
  );
  const storage = {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem(key: string, value: string) {
      kept.set(key, value);
      log.push(`keep ${key}=${value}`);
    },
    removeItem(key: string) {
      if (kept.delete(key)) log.push(`forget ${key}`);
    },
  };
  const listeners = () => ({
    addEventListener() {},
    removeEventListener() {},
  });
  const values: Record<string, unknown> = {
    localStorage: storage,
    location: new URL(`http://chat.test/${options.search ?? ""}`),
    history: { state: null, replaceState() {}, back() {}, forward() {} },
    navigator: {
      platform: "MacIntel",
      userAgent: "test",
      setAppBadge: async (n: number) => void log.push(`badge ${n}`),
      clearAppBadge: async () => void log.push("badge 0"),
    },
    document: {
      cookie: "",
      documentElement: {
        dataset: {},
        toggleAttribute() {},
        removeAttribute() {},
      },
      addEventListener: (kind: string) => log.push(`listen ${kind}`),
      removeEventListener: (kind: string) => log.push(`unlisten ${kind}`),
    },
  };
  const matchMedia = (query: string) => ({
    matches: query.includes("max-width") ? !!options.phone : false,
    ...listeners(),
  });
  values.window = {
    ...values,
    ...listeners(),
    matchMedia,
    requestAnimationFrame: () => 0,
    cancelAnimationFrame() {},
  };
  values.matchMedia = matchMedia;
  for (const [key, value] of Object.entries(values)) {
    before.push([key, Object.getOwnPropertyDescriptor(globalThis, key)]);
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value,
    });
  }
  return kept;
}

let draw: Awaited<ReturnType<typeof component>>;
function leavePage() {
  for (const [key, was] of before.splice(0).reverse())
    if (was) Object.defineProperty(globalThis, key, was);
    else delete (globalThis as Record<string, unknown>)[key];
}
beforeAll(async () => {
  log = [];
  before = [];
  // Svelte asks the page for its media queries as its modules load.
  page({});
  draw = await component(
    "features/application/AppShell.svelte",
    `export { createCell } from "./lib/cell.svelte";
   export { createEvent } from "./lib/event";
   export { writable, get as valueOf } from "svelte/store";
   export { welcomeLanding } from "./features/welcome/landing";
   export { threadsBox } from "./features/room-layout/threadsBox";
   export { ListBox } from "./features/application/shell/listBox.svelte";
   export { Arrival } from "./features/application/shell/arrival.svelte";
   export { PhoneNav } from "./features/application/shell/phoneNav.svelte";`,
  );
  leavePage();
}, 120_000);
beforeEach(() => {
  log = [];
  before = [];
  clock = { now: 1_000_000, waiting: new Map() };
  let id = 0;
  globalThis.setTimeout = ((run: () => void, ms = 0) => {
    clock.waiting.set(++id, { at: clock.now + ms, run });
    return id;
  }) as unknown as typeof setTimeout;
  globalThis.clearTimeout = ((one: number) =>
    void clock.waiting.delete(one)) as typeof clearTimeout;
  Date.now = () => clock.now;
  globalThis.fetch = (async (url: RequestInfo | URL) => {
    log.push(`fetch ${new URL(String(url), "http://chat.test").pathname}`);
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.setTimeout = real.setTimeout;
  globalThis.clearTimeout = real.clearTimeout;
  Date.now = real.now;
  globalThis.fetch = real.fetch;
  leavePage();
});

type Me = ReturnType<typeof account>;
type Store<T> = { set(value: T): void; update(run: (value: T) => T): void };
/** The app's frame on a page. `start`: where it opens, and who is signed in before the first draw. */
async function shell(
  options: {
    phone?: boolean;
    route?: object;
    me?: Me | null;
    search?: string;
    kept?: object;
    smart?: () => Promise<void>;
  } = {},
) {
  const kept = page(options);
  let told!: () => void;
  let parts!: {
    state: Store<Record<string, unknown>>;
    personal: Store<Record<string, unknown>>;
    facts: Store<object>;
  };
  let app!: Record<string, any>;
  const say =
    <A extends unknown[], R>(name: string, run: (...args: A) => R) =>
    (...args: A) => {
      log.push(name);
      return run(...args);
    };
  // The component makes its state from the copy of Svelte that it was built with: the first draw gives it.
  const services = new Proxy({} as Record<string, unknown>, {
    get: (_, key) => made()[key as string],
  });
  let ready: Record<string, any> | null = null;
  function made() {
    if (ready) return ready;
    const { createCell, createEvent, writable } = app;
    let started = false;
    const state = createCell({
      route: options.route ?? home,
      href: "http://chat.test/",
      navigationGeneration: 0,
      pane: null,
      sessionDenied: false,
      lifecycle: "idle",
    });
    const changed = createEvent();
    const personal = createCell({
      me: options.me ?? null,
      error: "",
      identityRevision: 0,
      updateAvailable: false,
      now: clock.now,
      online: {},
      agents: null,
    });
    const drawn = createCell(facts());
    const settings = createCell({ open: false });
    const events = { on: () => () => {} };
    parts = { state, personal, facts: drawn };
    told = () => changed.tell(state.peek());
    const session = {
      state: personal,
      facts: drawn,
      server: { peek: () => personal.peek().me },
      peek: () => personal.peek().me,
      identified: createEvent(),
      answered: createEvent(),
      // The Inbox's list is the one that follows the account's events.
      followed: { on: () => say("end the Inbox's list", () => {}) },
      invalidate() {},
      refresh: async () => {},
      api: {
        inboxThreads: say("read the Inbox", async () => ({
          threads: [],
          next: null,
        })),
        smartInbox: say("ask the smart Inbox's id", async () => ({
          id: SMART,
        })),
      },
    };
    const nothing = { subscribe: writable(null).subscribe };
    ready = {
      state,
      changed,
      personal: session,
      rootRoom: {
        state: createCell({ room: null, roomId: null, thread: "main" }),
        published: createEvent(),
      },
      phoneBar: createCell(false),
      pagePreview: createCell(null),
      stateModule: { setThreads() {} },
      account: {
        state: settings,
        open: say("open the settings", () => settings.set({ open: true })),
        close: say("close the settings", () => settings.set({ open: false })),
        current: () => true,
      },
      navigation: {
        appInstalled: nothing,
        creator: { close() {} },
        callbacks: {
          smartInbox: say(
            "open the smart Inbox",
            options.smart ?? (async () => {}),
          ),
        },
      },
      actions: { navigate() {}, home() {} },
      roomScope: () => null,
      ownsRoom: () => false,
      active: () => started,
      language: "pt",
      t: (text: string) => text,
      start: say("start", () => {
        started = true;
        state.update((value: object) => ({ ...value, lifecycle: "started" }));
        changed.tell(state.peek());
      }),
      dispose: say("end the services", () => {}),
    };
    return ready;
  }
  const effects = {
    origin: "http://chat.test",
    theme: () => "auto",
    setTheme() {},
    setLanguage() {},
    documentLanguage: say("name the language", () => {}),
    listenTheme: say("listen theme", () => say("unlisten theme", () => {})),
    listenNavigation: say("listen links", () =>
      say("unlisten links", () => {}),
    ),
    back() {},
  };
  app = draw.app;
  const running = draw({ services, effects, roomSnippet: () => {} });
  const flush = async () => {
    app.flush();
    await turn();
    app.flush();
    await turn();
    app.flush();
  };
  await flush();
  return {
    kept,
    app,
    parts,
    flush,
    stop: running.stop,
    go: (route: object) => {
      parts.state.update((value) => ({
        ...value,
        route,
        navigationGeneration: (value.navigationGeneration as number) + 1,
      }));
      told();
      return flush();
    },
    /** The account as /api/me gives it, or the same one again (`again`): a new object each time. */
    answer(me: Me | null) {
      parts.personal.update((value) => ({ ...value, me }));
      return flush();
    },
    again() {
      parts.personal.update((value) => ({
        ...value,
        me: structuredClone(value.me),
        now: clock.now,
      }));
      return flush();
    },
    async pass(ms: number) {
      const end = clock.now + ms;
      for (;;) {
        const next = [...clock.waiting].sort((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > end) break;
        clock.waiting.delete(next[0]);
        clock.now = next[1].at;
        next[1].run();
        await flush();
      }
      clock.now = end;
      await flush();
    },
  };
}

test("a computer: the account arrives, and the home lands in the smart Inbox", async () => {
  const one = await shell();
  expect(seen()).toEqual([
    "name the language",
    "listen theme",
    "listen links",
    "listen keydown",
    "listen keydown",
    "start",
  ]);
  await one.answer(account({ email: "new@example.test" }));
  expect(seen()).toEqual([
    "badge 0",
    "open the smart Inbox",
    "ask the smart Inbox's id",
    "read the Inbox",
    "keep vb:smart-inbox:new@example.test=si00000000000000000000",
  ]);
  await one.again();
  await one.pass(60_000);
  expect(seen()).toEqual(["open the smart Inbox"]);
  one.stop();
  await one.flush();
  expect(seen()).toEqual([
    "unlisten theme",
    "unlisten links",
    "unlisten keydown",
    "unlisten keydown",
    "end the Inbox's list",
    "end the services",
  ]);
});

test("a computer: the account is there at the first draw", async () => {
  const one = await shell({ me: account() });
  expect(seen()).toEqual([
    "badge 0",
    "name the language",
    "listen theme",
    "listen links",
    "listen keydown",
    "listen keydown",
    "start",
    "open the smart Inbox",
    "read the Inbox",
  ]);
  one.stop();
});

test("the landing that could not open waits for a click, and another page clears it", async () => {
  const one = await shell({
    me: account(),
    smart: () => Promise.reject(new Error("offline")),
  });
  seen();
  await one.again();
  expect(seen()).toEqual([]);
  await one.go(inRoom("one"));
  await one.go(home);
  expect(seen()).toEqual(["open the smart Inbox", "read the Inbox"]);
  one.stop();
});

test("a landing that ended on the home opens again at the next news of the account", async () => {
  const one = await shell({ me: account() });
  seen();
  await one.again();
  expect(seen()).toContain("open the smart Inbox");
  one.stop();
});

test("a new person: the welcome in place of the landing", async () => {
  const one = await shell();
  seen();
  await one.answer(account({ books: [] }));
  expect(seen()).toEqual([
    "badge 0",
    "keep vb:preview-welcome=1",
    "fetch /api/smart-inbox",
    "read the Inbox",
  ]);
  await one.again();
  expect(seen()).toEqual([]);
  await one.pass(3_000);
  expect(seen()).toEqual(["fetch /api/smart-inbox"]);
  await one.go(inRoom("one"));
  seen();
  await one.pass(29_000);
  expect(seen()).toEqual([]);
  await one.pass(2_000);
  expect(seen()).toEqual(["fetch /api/smart-inbox"]);
  one.stop();
});

test("the DM that the welcome became opens again after a reload", async () => {
  const one = await shell({
    me: account(),
    kept: {
      "vb:preview-welcome": "1",
      "vb:welcome-done": ANA,
      "vb:welcome-dm-open": ANA,
      [`vb:welcome:${ANA}`]: JSON.stringify({ finished: true }),
    },
  });
  expect(seen()).toEqual([
    "badge 0",
    "keep vb:welcome-dm-open=ana@example.test",
    "fetch /api/smart-inbox",
    "name the language",
    "listen theme",
    "listen links",
    "listen keydown",
    "listen keydown",
    "start",
    "fetch /api/smart-inbox",
    "read the Inbox",
  ]);
  await one.go(inRoom("one"));
  expect(seen()).toEqual([
    "forget vb:welcome-dm-open",
    "fetch /api/smart-inbox",
  ]);
  one.stop();
});

test("that DM, when the account comes after the first draw", async () => {
  const one = await shell({
    kept: {
      "vb:preview-welcome": "1",
      "vb:welcome-done": ANA,
      "vb:welcome-dm-open": ANA,
      [`vb:welcome:${ANA}`]: JSON.stringify({ finished: true }),
    },
  });
  seen();
  await one.answer(account());
  // The landing opens before the welcome is there: its room comes in place of the DM.
  expect(seen()).toEqual([
    "badge 0",
    "open the smart Inbox",
    "keep vb:welcome-dm-open=ana@example.test",
    "fetch /api/smart-inbox",
    "read the Inbox",
  ]);
  one.stop();
});

test("the settings hold the account's session while they are open", async () => {
  const one = await shell({ route: { kind: "settings" } });
  seen();
  await one.answer(account());
  expect(seen()).toEqual(["badge 0", "open the settings"]);
  await one.again();
  expect(seen()).toEqual([]);
  await one.go({ kind: "archived" });
  expect(seen()).toEqual(["close the settings"]);
  one.stop();
});

test("a phone that starts in a room builds its home when the page is quiet", async () => {
  const one = await shell({
    phone: true,
    route: inRoom("one"),
    me: account(),
  });
  expect(seen()).toEqual([
    "badge 0",
    "name the language",
    "listen theme",
    "listen links",
    "listen keydown",
    "listen keydown",
    "start",
  ]);
  await one.pass(1_500);
  await one.again();
  await one.pass(1_500);
  expect(seen()).toEqual([]);
  await one.pass(600);
  expect(seen()).toEqual(["read the Inbox"]);
  await one.go(home);
  expect(seen()).toEqual([]);
  await one.pass(500);
  expect(seen()).toEqual(["read the Inbox"]);
  one.stop();
});

test("the icon's number follows the facts, and waits for the account", async () => {
  const one = await shell({ route: inRoom("one") });
  one.parts.facts.set(facts(2));
  await one.flush();
  expect(seen().filter((line) => line.startsWith("badge"))).toEqual([]);
  await one.answer(account());
  one.parts.facts.set(facts(3));
  await one.flush();
  one.parts.facts.set(facts(0));
  await one.flush();
  expect(seen().filter((line) => line.startsWith("badge"))).toEqual([
    "badge 2",
    "badge 3",
    "badge 0",
  ]);
  one.stop();
});

// The frame's own parts (ShellFrame): each alone, on a page with the same fakes.
test("another session's choice of the list's box is read when the list comes", () => {
  const kept = page({});
  const { app } = draw;
  const dm = app.state(false);
  const stop = app.effect_root(
    () =>
      new app.ListBox(
        {
          settings: false,
          homeInbox: false,
          get dmRoute() {
            return app.get(dm);
          },
        },
        { reveal: "all", holdsPage: false },
        () => false,
        () => false,
      ),
  );
  kept.set("vb.threadsClosed", "1");
  app.flush();
  expect(app.valueOf(app.threadsBox)).toBe(false);
  app.set(dm, true);
  app.flush();
  expect(app.valueOf(app.threadsBox)).toBe(true);
  app.threadsBox.toggle();
  stop();
});

test("the app comes in around the room that the welcome made, in three steps", () => {
  page({});
  const { app } = draw;
  let arrival!: { stage: number; on: boolean };
  const landing = app.state(null);
  const stop = app.effect_root(() => {
    arrival = new app.Arrival({ roomPage: true, roomId: "one" }, () =>
      app.get(landing),
    );
  });
  app.flush();
  expect([arrival.stage, arrival.on]).toEqual([3, false]);
  app.set(landing, { room: "one", at: clock.now });
  app.flush();
  expect([arrival.stage, arrival.on]).toEqual([0, true]);
  const steps = [...clock.waiting.values()].sort((a, b) => a.at - b.at);
  expect(
    steps.map((step) => {
      step.run();
      return [arrival.stage, arrival.on];
    }),
  ).toEqual([
    [1, true],
    [2, true],
    [3, false],
  ]);
  stop();
  expect(clock.waiting.size).toBe(0);
});

test("the phone's foot bar is not on a page whose session was denied", () => {
  page({ phone: true });
  const { app } = draw;
  const denied = app.state(false);
  let nav!: { shown: boolean };
  const stop = app.effect_root(() => {
    nav = new app.PhoneNav(
      {
        kind: "home",
        smartMain: false,
        get denied() {
          return app.get(denied);
        },
      },
      () => true,
      () => false,
      { current: () => true, home() {} },
    );
  });
  expect(nav.shown).toBe(true);
  app.set(denied, true);
  app.flush();
  expect(nav.shown).toBe(false);
  stop();
});
