// A thread that is newer than this device's copy of its room (the Inbox lists it first): it opens. "Esta thread não
// existe mais." only when a room state read after you asked for the thread does not have it.
import { afterEach, expect, test } from "bun:test";
import type { HomeApi } from "../web/features/home/api";
import type { RoomNotice } from "../web/features/home/connection";
import type { ApplicationRoomIntent } from "../web/features/application/types";
import type { RoomTarget } from "../web/features/home/model";
import type { Room } from "../shared/room";
import type { ContentRpcClient } from "../shared/contentRpc";
import type { RoomCache } from "../web/features/room-cache/store";
import { createApplicationServices } from "../web/features/application/services";

const ME = "ana@example.com",
  ROOM = "aaaaaaaaaaaa",
  OLD = "old",
  NEW = "new";
const realTimeout = globalThis.setTimeout;
afterEach(() => void (globalThis.setTimeout = realTimeout));
const settle = async () => {
  for (let n = 0; n < 6; n++) await new Promise((done) => realTimeout(done, 1));
};
const epic = (id: string) => ({
  id,
  title: `Thread ${id}`,
  tasks: [],
  from_msg: null,
  owner: ME,
  created: 1,
  last: 1,
});
const message = (id: number, thread: string) => ({
  id,
  thread,
  author: "bia@example.com",
  ts: id,
  text: `m${id}`,
});

async function app(more: { persist?: false } = {}) {
  let href = "http://x/",
    entry: unknown = null,
    online = true,
    popped = () => {},
    timer = 0,
    notify = (_notice: RoomNotice) => {};
  const server = {
    epics: [epic(OLD)],
    messages: [message(1, "main"), message(2, OLD)],
    rev: 1,
  };
  const timers = new Map<number, { fn: () => void; ms: number }>();
  const put = (fn: () => void, ms: number) => (
    timers.set(++timer, { fn, ms }),
    timer
  );
  globalThis.setTimeout = ((fn: () => void, ms = 0) =>
    ms < 200 ? realTimeout(fn, ms) : put(fn, ms)) as typeof setTimeout;
  const reads: { thread: string; resume?: unknown }[] = [],
    saved = new Map<string, Room>(),
    intents: ApplicationRoomIntent[] = [];
  const services = createApplicationServices({
    browser: {
      origin: "http://x",
      href: () => href,
      history: {
        get state() {
          return entry;
        },
        pushState(value: unknown, _title: string, url: string) {
          entry = value;
          href = new URL(url, href).href;
        },
        replaceState(value: unknown, _title: string, url: string) {
          entry = value;
          href = new URL(url, href).href;
        },
        back() {},
      },
      socketUrl: (path: string) => `ws://x${path}`,
      visible: () => true,
      listenVisibility: () => () => {},
      seen: () => true,
      listenSeen: () => () => {},
      listenPop: (callback: () => void) => ((popped = callback), () => {}),
      enqueue: queueMicrotask,
      navigateDocument() {},
      reload() {},
      logoutPost: async () => ({ ok: true }),
      logoutWarning() {},
      logoutFailure() {},
      phone: () => false,
      shellVersion: null,
      storage: null,
      clock: {
        now: () => Date.now(),
        schedule: put,
        cancel: (id: number) => void timers.delete(id),
      },
    } as never,
    pwa: () =>
      ({
        account() {},
        beforeLogout: async () => {},
        dispose() {},
        alert() {},
      }) as never,
    homeApi: new Proxy({} as HomeApi, {
      get: (_api, name) => async () => {
        if (name !== "me") throw new Error("offline");
        return {
          email: ME,
          name: "Ana",
          books: [{ id: ROOM, title: "Sala", members: ME, dm: 0 }],
          friends: [],
          waits: [],
          v: "1",
          flags: { dataflow: "wsme" },
        };
      },
    }),
    contentRpc: {
      async call(method: string, params: { thread: string; resume?: unknown }) {
        const failed = {
          ok: false,
          error: { code: -32603, message: "network" },
        };
        if (method !== "room.get") return failed;
        reads.push({ thread: params.thread, resume: params.resume });
        if (!online) return failed;
        return {
          ok: true,
          result: {
            t: "state",
            id: ROOM,
            me: ME,
            members: [ME],
            suggestions: [],
            online: [],
            book: { title: "Sala", owner: ME },
            at: 5,
            rev: server.rev,
            epics: server.epics,
            // As the Book answers a resume: only the news.
            ...(params.resume
              ? {
                  resume: true,
                  messages: server.messages.filter(
                    (m) => m.id > (params.resume as { since: number }).since,
                  ),
                }
              : { messages: server.messages }),
          },
        };
      },
      batch: async (calls: { params: { ids: number[] } }[]) =>
        calls.map(({ params }) => ({
          ok: true,
          result: {
            items: server.messages.filter((m) => params.ids.includes(m.id)),
            acks: [],
            missing: [],
          },
        })),
    } as unknown as ContentRpcClient,
    ...(more.persist === false
      ? {}
      : {
          roomCache: {
            load: async (_who: string, id: string) => saved.get(id) ?? null,
            save: (_who: string, room: Room) => void saved.set(room.id, room),
            drop: (id: string) => void saved.delete(id),
            keep() {},
            clear: () => saved.clear(),
          } as unknown as RoomCache,
        }),
    personalConnection: ((options: {
      onRoom?: (notice: RoomNotice) => void;
    }) => {
      notify = (notice) => options.onRoom?.(notice);
      return { start() {}, dispose() {}, visibility() {}, online() {} };
    }) as never,
  });
  // The room's view (RoomShell): it is there while the room is drawn, and takes each place to open.
  let detach = () => {},
    drawn: number | null = null;
  const look = () => {
    const scope = services.roomScope();
    if ((scope?.roomGeneration ?? null) === drawn) return;
    drawn = scope?.roomGeneration ?? null;
    detach();
    detach = () => {};
    if (scope)
      detach = services.attachRoom(scope, {
        beforeNavigation() {},
        reset() {},
        consumePop: () => false,
        deferNavigation: () => false,
        onTarget: (intent: ApplicationRoomIntent) => void intents.push(intent),
        onTransition() {},
        onTerminal() {},
      });
  };
  const unlook = services.rootRoom.state.subscribe(() => queueMicrotask(look));
  services.start();
  await settle();
  /** Runs the page's timers that are due within `ms`. */
  const later = async (ms = Infinity) => {
    for (const [id, due] of [...timers])
      if (due.ms <= ms) {
        timers.delete(id);
        due.fn();
      }
    await settle();
  };
  const go = async (target: RoomTarget | "/") => {
    services.actions.navigate(target);
    await settle();
  };
  return {
    services,
    server,
    saved,
    reads,
    intents,
    later,
    go,
    network: (on: boolean) => (online = on),
    /** Someone opens a thread in the room, as /realtime tells it: the thread (a state change), then its message. */
    async newThread() {
      server.epics = [...server.epics, epic(NEW)];
      server.messages = [...server.messages, message(3, NEW)];
      server.rev = 2;
      notify({ book: ROOM, ids: [], change: "state", what: "epics", seq: 1 });
      notify({ book: ROOM, ids: [3], change: "new", seq: 2 });
      await settle();
    },
    /** The browser's Back or Forward to this address. */
    async pop(path: string) {
      href = new URL(path, href).href;
      popped();
      await settle();
    },
    room: () => services.rootRoom.read(),
    /** The room was open here, and you went back to the Inbox. */
    async visited() {
      await go({ roomId: ROOM, thread: "main" });
      expect(services.rootRoom.read().phase).toBe("live");
      await go("/");
      intents.length = reads.length = 0;
    },
    end() {
      unlook();
      services.dispose();
    },
  };
}
const gone = (intents: ApplicationRoomIntent[]) =>
  intents.map((intent) => intent.unavailableThread).filter(Boolean);

for (const persist of [undefined, false] as const)
  test(`a thread newer than the ${persist === false ? "room in memory" : "saved room"} opens, with one read`, async () => {
    const a = await app({ persist });
    await a.visited();
    await a.newThread();
    if (persist !== false) {
      // The saved copy took the message and skipped the thread: this is what the Inbox's row opens on.
      const copy = a.saved.get(ROOM)!;
      expect(copy.messages.map((m) => m.id)).toContain(3);
      expect(copy.epics.map((e) => e.id)).toEqual([OLD]);
    }
    await a.go({ roomId: ROOM, thread: NEW, inbox: true });
    expect(gone(a.intents)).toEqual([]);
    expect(a.intents.map((intent) => intent.target.thread)).toEqual([NEW]);
    expect(a.room().thread).toBe(NEW);
    expect(a.room().phase).toBe("live");
    // The read of every open, still resumed from the copy.
    expect(a.reads).toHaveLength(1);
    expect(a.reads[0]).toMatchObject({ thread: NEW, resume: { rev: 1 } });
    a.end();
  });

test("a link to a message in a new thread keeps its message", async () => {
  const a = await app();
  await a.visited();
  await a.newThread();
  await a.go({ roomId: ROOM, thread: NEW, messageId: 3 });
  expect(a.intents.map(({ target }) => target)).toMatchObject([
    { thread: NEW, messageId: 3 },
  ]);
  a.end();
});

test("while the read is out nothing says that the thread is gone; offline it says it could not open, and opens when it can", async () => {
  const a = await app();
  await a.visited();
  await a.newThread();
  a.network(false);
  await a.go({ roomId: ROOM, thread: NEW, inbox: true });
  expect(a.room().phase).toBe("loading");
  expect(a.room().thread).toBe(NEW);
  expect(a.services.roomScope()).toBeNull();
  await a.later(5_000);
  expect(a.room().phase).toBe("loading");
  // Not for ever.
  await a.later(10_000);
  expect(a.room().phase).toBe("stalled");
  expect(a.intents).toEqual([]);
  // It is still asked: back online it opens by itself.
  a.network(true);
  await a.later();
  expect(a.room().phase).toBe("live");
  expect(a.intents.map((intent) => intent.target.thread)).toEqual([NEW]);
  expect(gone(a.intents)).toEqual([]);
  a.end();
});

test("Tentar de novo after it could not open: it opens", async () => {
  const a = await app();
  await a.visited();
  await a.newThread();
  a.network(false);
  await a.go({ roomId: ROOM, thread: NEW });
  await a.later(10_000);
  expect(a.room().phase).toBe("stalled");
  a.network(true);
  a.services.actions.retryRoom();
  await settle();
  expect(a.intents.map((intent) => intent.target.thread)).toEqual([NEW]);
  // The first open's timer is not this one's.
  await a.later();
  expect(a.room().phase).toBe("live");
  a.end();
});

test("a deleted thread: the fresh state says so, and the room opens on main", async () => {
  const a = await app();
  await a.visited();
  await a.go({ roomId: ROOM, thread: "dead" });
  expect(gone(a.intents)).toEqual(["dead"]);
  expect(a.intents.at(-1)!.target.thread).toBe("main");
  expect(a.room().thread).toBe("main");
  expect(a.reads).toHaveLength(1);
  a.end();
});

test("a thread that the saved room has opens at once, also offline", async () => {
  const a = await app();
  await a.visited();
  a.network(false);
  await a.go({ roomId: ROOM, thread: OLD });
  expect(a.room().phase).toBe("cached");
  expect(a.intents.map((intent) => intent.target.thread)).toEqual([OLD]);
  expect(a.reads).toHaveLength(1);
  a.end();
});

test("from the saved room still on screen, a thread that it lacks waits too", async () => {
  const a = await app();
  await a.visited();
  await a.newThread();
  a.network(false);
  await a.go({ roomId: ROOM, thread: OLD });
  expect(a.room().phase).toBe("cached");
  await a.go({ roomId: ROOM, thread: NEW });
  expect(a.room().phase).toBe("loading");
  expect(gone(a.intents)).toEqual([]);
  a.network(true);
  await a.later(5_000);
  expect(a.intents.at(-1)!.target.thread).toBe(NEW);
  expect(gone(a.intents)).toEqual([]);
  a.end();
});

test("a thread that the computer reopens by itself, gone from the saved room: the threads list at once, as before", async () => {
  const a = await app();
  await a.visited();
  await a.go({ roomId: ROOM, thread: OLD });
  // Deleted while you look at it.
  a.server.epics = [];
  a.services.rootRoom.resync();
  await a.later(5_000);
  expect(a.saved.get(ROOM)!.epics).toEqual([]);
  await a.go("/");
  a.network(false);
  a.intents.length = 0;
  await a.go({ roomId: ROOM });
  expect(a.room().phase).toBe("cached");
  expect(a.intents.at(-1)!.target).toMatchObject({ threads: true });
  expect(gone(a.intents)).toEqual([]);
  a.end();
});

test("the room is open and does not have the thread yet: it is read again before anything is said", async () => {
  const a = await app();
  await a.go({ roomId: ROOM, thread: OLD, inbox: true });
  a.intents.length = a.reads.length = 0;
  // Between threads that it has: no read.
  await a.go({ roomId: ROOM, thread: "main", inbox: true });
  await a.go({ roomId: ROOM, thread: OLD, inbox: true });
  expect(a.reads).toHaveLength(0);
  // The realtime socket is down: nothing told the room of the thread.
  a.server.epics = [...a.server.epics, epic(NEW)];
  a.server.rev = 2;
  await a.go({ roomId: ROOM, thread: NEW, inbox: true });
  expect(gone(a.intents)).toEqual([]);
  expect(a.room().thread).toBe(NEW);
  expect(a.reads).toHaveLength(1);
  // Back to the Inbox leaves it.
  await a.pop("/");
  expect(a.room().roomId).toBeNull();
  a.end();
});
