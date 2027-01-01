// A notification opens the app on a thread: the account (/api/me), the room and "the room is open" (room.here) go to the
// server at the same time. An open reads the room there, so an account that the server reads after that says that
// everything is read, and the thread has no unread line. Whatever comes first, the app must learn what you had read
// BEFORE this open, and the room must be read after that.
import { expect, test } from "bun:test";
import type { AccountCopy } from "../web/features/state/accountCache";
import type { HomeApi } from "../web/features/home/api";
import type { ContentRpcClient } from "../shared/contentRpc";
import type { MeResult } from "../shared/schemas";
import { createApplicationServices } from "../web/features/application/services";
import {
  createHttpRoomConnection,
  type DataflowApi,
  type DataflowHub,
} from "../web/features/ws-me-dataflow/dataflow";

const ANA = "ana@example.test",
  ROOM = "aaaaaaaaaaaa",
  READ = 10,
  NEWEST = 22;
const turn = () => new Promise((done) => setTimeout(done, 5));

/** The app on the thread's address, and a server that moves the read point as the Book does (roomHere). Each request
 *  waits until the test lets it reach the server (`arrive`) and lets its answer go back (`answer`). */
function app(copy: MeResult | null) {
  const href = `http://x/b/${ROOM}?t=t1`;
  let read = READ,
    seen = true,
    listening = () => {},
    tab: "away" | "hidden" | "seen" = "away";
  const threads = new Set<string>();
  const reading = (thread: string) => {
    read = NEWEST;
    threads.add(thread);
  };
  const open: { name: string; arrive(): void; answer(): void }[] = [];
  const request = <T>(name: string, run: () => T) =>
    new Promise<T>((resolve) => {
      let out: { value: T } | null = null;
      const one = {
        name,
        arrive: () => void (out ??= { value: run() }),
        answer() {
          one.arrive();
          open.splice(open.indexOf(one), 1);
          resolve(out!.value);
        },
      };
      open.push(one);
    });
  const me = () =>
    ({
      email: ANA,
      name: "Ana",
      books: [
        {
          id: ROOM,
          title: "Produto",
          members: ANA,
          read_id: read,
          last_human_id: NEWEST,
          last_agent_id: 0,
          updated_at: 1,
        },
      ],
      folders: [],
      waits: [],
      flags: { dataflow: "wsme" },
      friends: [],
      v: "1",
    }) as unknown as MeResult;
  const state = () => ({
    t: "state",
    id: ROOM,
    me: ANA,
    members: [ANA],
    messages: Array.from({ length: NEWEST }, (_, index) => ({
      id: index + 1,
      thread: "t1",
      author: "bruno@example.test",
      ts: index + 1,
      text: `line ${index + 1}`,
    })),
    epics: [
      {
        id: "t1",
        title: "Tema",
        tasks: [],
        from_msg: null,
        owner: ANA,
        created: 1,
        last: 1,
      },
    ],
    suggestions: [],
    online: [],
    book: { title: "Produto", owner: ANA },
    at: 5,
    rev: 1,
  });
  const contentRpc = {
    call(method: string, params: Record<string, unknown>) {
      if (method === "room.get")
        return request("room", () => ({ ok: true, result: state() }));
      // The room keeps what the last room.here said (`hidden`), and thread.open reads only when that was "seen".
      if (method === "room.here")
        return request("here", () => {
          const visible = params.visible !== false;
          tab = params.here ? (visible ? "seen" : "hidden") : "away";
          if (tab === "seen") reading(params.thread as string);
          return { ok: true, result: { online: [ANA], opened: true } };
        });
      const command = params.command as
        { t: string; thread: string } | undefined;
      if (method === "room.command" && command?.t === "thread.open")
        return request("thread.open", () => {
          if (tab !== "hidden") {
            tab = "seen";
            reading(command.thread);
          }
          return { ok: true, result: { events: [] } };
        });
      return Promise.resolve({
        ok: false,
        error: { code: -32603, message: "offline" },
      });
    },
  } as unknown as ContentRpcClient;
  const services = createApplicationServices({
    browser: {
      origin: "http://x",
      href: () => href,
      history: {
        state: null,
        pushState() {},
        replaceState() {},
        back() {},
      },
      socketUrl: (path) => `http://x${path}`,
      visible: () => true,
      listenVisibility: () => () => {},
      seen: () => seen,
      listenSeen(callback) {
        const before = listening;
        listening = () => (before(), callback());
        return () => {};
      },
      listenPop: () => () => {},
      enqueue: queueMicrotask,
      navigateDocument() {},
      reload() {},
      logoutPost: async () => ({ ok: true }),
      logoutWarning() {},
      logoutFailure() {},
      shellVersion: null,
      storage: null,
      phone: () => true,
      clock: { now: () => Date.now(), schedule: () => 0, cancel() {} } as never,
    },
    pwa: () =>
      ({
        account() {},
        beforeLogout: async () => {},
        dispose() {},
        alert() {},
      }) as never,
    homeApi: new Proxy({} as HomeApi, {
      get: (_api, name) => () =>
        name === "me"
          ? request("account", me)
          : Promise.reject(new Error("offline")),
    }),
    ...(copy
      ? {
          accountCopy: {
            key: "k",
            value: () => ({ me: copy, inbox: null }) as unknown as AccountCopy,
            ready: Promise.resolve(null),
            cache: { save() {}, clear() {} },
          } as never,
        }
      : {}),
    contentRpc,
    personalConnection: () =>
      ({ start() {}, dispose() {}, visibility() {}, online() {} }) as never,
  });
  services.start();
  const step = async (name: string, way: "arrive" | "answer") => {
    await turn();
    const waiting = open.filter((one) => one.name === name);
    if (!waiting.length) throw new Error(`no request waits: ${name}`);
    for (const one of waiting) one[way]();
    await turn();
  };
  return {
    services,
    arrive: (name: string) => step(name, "arrive"),
    answer: (name: string) => step(name, "answer"),
    /** Everything that still waits comes. */
    async settle() {
      for (let left = 10; left; left--) {
        await turn();
        for (const one of [...open]) one.answer();
      }
    },
    look(now: boolean) {
      seen = now;
      listening();
    },
    /** The read point that the thread's unread line starts from. */
    point: () => services.stateModule.openedReadPoint(ROOM, "t1"),
    known: () => services.stateModule.accountKnown(),
    /** What the server has as read, and the threads that it read. */
    read: () => read,
    threads: () => [...threads].sort(),
    /** What the room knows about this tab. */
    tab: () => tab,
    waiting: () => open.map((one) => one.name),
    bold: () =>
      services.stateModule.drawn.peek().conversations.get(`${ROOM}/main`)?.bold,
  };
}
type App = ReturnType<typeof app>;

const ORDERS: Record<string, (one: App) => Promise<void>> = {
  "the account, the open, the room": async (one) => {
    await one.answer("account");
    await one.answer("here");
    await one.answer("room");
  },
  "the open reaches the server before the account": async (one) => {
    await one.arrive("here");
    await one.answer("account");
    await one.answer("room");
  },
  "the room answers before the account": async (one) => {
    await one.arrive("account");
    await one.answer("here");
    await one.answer("room");
    await one.answer("account");
  },
  "the room answers first, and then the open": async (one) => {
    await one.answer("room");
    await one.answer("here");
    await one.answer("account");
  },
};
const saved = {
  email: ANA,
  name: "Ana",
  books: [{ id: ROOM, title: "Produto", members: ANA, read_id: 3 }],
  folders: [],
  waits: [],
  flags: { dataflow: "wsme" },
  friends: [],
  v: "1",
} as unknown as MeResult;

for (const [copy, name] of [
  [null, "no saved account"],
  [saved, "a saved account"],
] as const)
  for (const [order, run] of Object.entries(ORDERS))
    test(`${name}: ${order}`, async () => {
      const one = app(copy);
      await run(one);
      await one.settle();
      expect(one.known()).toBe(true);
      expect(one.point()).toBe(READ);
      // And the open reads the room, there and on this screen.
      expect(one.read()).toBe(NEWEST);
      expect(one.tab()).toBe("seen");
      expect(!!one.bold()).toBe(false);
      one.services.dispose();
    });

for (const [copy, name] of [
  [null, "no saved account"],
  [saved, "a saved account"],
] as const) {
  test(`${name}: a room that you leave before the account answers is read`, async () => {
    const one = app(copy);
    await one.answer("here");
    expect(one.read()).toBe(READ);
    one.services.actions.navigate("/");
    await one.settle();
    expect(one.read()).toBe(NEWEST);
    expect(one.threads()).toEqual(["t1"]);
    expect(one.tab()).toBe("away");
    one.services.dispose();
  });
  test(`${name}: a page that nobody sees reads nothing when the room closes`, async () => {
    const one = app(copy);
    await one.answer("here");
    one.look(false);
    one.services.actions.navigate("/");
    await one.settle();
    expect(one.read()).toBe(READ);
    expect(one.tab()).toBe("away");
    one.services.dispose();
  });
  test(`${name}: "nobody looks" does not land after "seen"`, async () => {
    const one = app(copy);
    await one.answer("account");
    // The first room.here is still on its way, so the second one waits.
    expect(one.waiting().filter((name) => name === "here")).toHaveLength(1);
    await one.settle();
    expect(one.tab()).toBe("seen");
    expect(one.point()).toBe(READ);
    one.services.dispose();
  });
  test(`${name}: another thread, before the room heard of the open, keeps the line; both threads are read`, async () => {
    const one = app(copy);
    await turn();
    one.services.rootRoom.send({ t: "thread.open", thread: "main" });
    await turn();
    expect(one.waiting()).not.toContain("thread.open");
    await one.answer("here");
    await one.answer("thread.open");
    expect(one.read()).toBe(READ);
    await one.answer("account");
    expect(one.point()).toBe(READ);
    await one.settle();
    expect(one.threads()).toEqual(["main", "t1"]);
    one.services.dispose();
  });
}

test("a room.here that never answers holds the next one for 10 s only", async () => {
  const sent: boolean[] = [],
    timers = new Map<number, () => void>();
  let timer = 0,
    look = () => {};
  const never = () => new Promise<never>(() => {});
  const link = createHttpRoomConnection({
    url: () => `http://x/ws/${ROOM}?t=t1`,
    onEvent() {},
    onRemoved() {},
    onUnavailable() {},
    hub: { listen: () => () => {} } as unknown as DataflowHub,
    api: {
      room: never,
      here(_room: string, _thread: string, here: boolean) {
        sent.push(here);
        return never();
      },
    } as unknown as DataflowApi,
    listenSeen: (callback) => ((look = callback), () => {}),
    schedule: ((run: () => void, ms: number) => {
      if (ms === 10_000) timers.set(++timer, run);
      return timer;
    }) as never,
    cancel: (() => {}) as never,
  } as Parameters<typeof createHttpRoomConnection>[0]);
  link.start();
  look();
  await turn();
  expect(sent).toEqual([true]);
  for (const run of timers.values()) run();
  await turn();
  expect(sent).toEqual([true, true]);
  link.dispose();
});
