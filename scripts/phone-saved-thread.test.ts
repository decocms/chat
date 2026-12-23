// The saved messages in the loading screen of a room that is not on this phone (flag `native_back`,
// web/features/room-shell/savedThread.ts). They are to look at only: each test holds one of its limits.
import { expect, test } from "bun:test";
import type { HomeApi } from "../web/features/home/api";
import type { Message, Room, RoomEvent } from "../shared/room";
import { ContentErrorCode, type ContentRpcClient } from "../shared/contentRpc";
import type { RoomCache } from "../web/features/room-cache/store";
import { createApplicationServices } from "../web/features/application/services";
import { savedThread } from "../web/features/room-shell/savedThread";

const ME = "ana@example.com",
  BRUNO = "bruno@example.com",
  ROOM = "aaaaaaaaaaaa",
  THREAD = "t1";
const line = (id: number, more: Partial<Message> = {}) =>
  ({
    id,
    thread: THREAD,
    author: BRUNO,
    ts: 1_000 + id,
    text: `line ${id}`,
    ...more,
  }) as Message;
const settle = async () => {
  for (let n = 0; n < 5; n++) await new Promise((done) => setTimeout(done, 2));
};

async function app(
  more: {
    flag?: boolean;
    phone?: boolean;
    live?: boolean;
    prefetch?: boolean;
  } = {},
) {
  let href = "http://x/",
    entry: unknown = null,
    email = ME,
    dataflow = "wsme",
    refusal: { code: number; message: string } | null = null,
    link: {
      onEvent(event: RoomEvent): void;
      onRemoved(): void;
      onUnavailable(): void;
    } | null = null;
  const timers: (() => void)[] = [],
    saved: string[] = [],
    urls: string[] = [],
    sent: unknown[] = [],
    reads: string[] = [];
  const homeApi = new Proxy({} as HomeApi, {
    get: (_api, name) => async () => {
      if (name !== "me") throw new Error("offline");
      return {
        email,
        name: "Ana",
        books: [
          {
            id: ROOM,
            title: "Sala",
            members: `${ME},${BRUNO}`,
            dm: 0,
            updated_at: 5,
            read_id: 0,
          },
        ],
        friends: [],
        waits: [],
        v: "1",
        flags: {
          native_back: more.flag !== false,
          ...(more.prefetch === false ? {} : { thread_prefetch: true }),
          dataflow,
        },
      };
    },
  });
  const rpc = {
    async call(method: string, params: { thread?: string }) {
      reads.push(method);
      if (method === "room.get" && refusal)
        return { ok: false, error: refusal };
      if (method !== "messages.list") return { ok: false, error: { code: 0 } };
      return {
        ok: true,
        result: {
          items: [1, 2, 3].map((id) => line(id, { thread: params.thread })),
          acks: [],
          nextCursor: null,
          hasMore: false,
        },
      };
    },
    batch: async () => [],
  } as unknown as ContentRpcClient;
  const roomCache = {
    load: async () => null,
    save: (_account: string, room: Room) => void saved.push(room.id),
    drop() {},
    keep() {},
    clear() {},
  } as unknown as RoomCache;
  const services = createApplicationServices({
    browser: {
      origin: "http://x",
      href: () => href,
      history: {
        get state() {
          return entry;
        },
        pushState(state, _title, url) {
          entry = state;
          href = new URL(String(url), href).href;
        },
        replaceState(state, _title, url) {
          entry = state;
          href = new URL(String(url), href).href;
        },
        back() {},
      },
      socketUrl: (path: string) => `ws://x${path}`,
      visible: () => true,
      listenVisibility: () => () => {},
      seen: () => true,
      listenSeen: () => () => {},
      listenPop: () => () => {},
      enqueue: queueMicrotask,
      navigateDocument() {},
      reload() {},
      logoutPost: async () => ({ ok: true }),
      logoutWarning() {},
      logoutFailure() {},
      shellVersion: null,
      storage: null,
      dev: true,
      phone: () => more.phone !== false,
      clock: {
        now: () => Date.now(),
        schedule: (fn: () => void) => timers.push(fn),
        cancel() {},
      },
    } as never,
    pwa: () =>
      ({
        account() {},
        beforeLogout: async () => {},
        dispose() {},
        alert() {},
      }) as never,
    homeApi,
    contentRpc: rpc,
    roomCache,
    threadPrefetch: { idb: undefined, allowed: () => true },
    roomConnection: (options) => {
      link = options as unknown as typeof link;
      return {
        start: () => void urls.push(options.url("")),
        dispose() {},
        send: (command: unknown) => !!sent.push(command),
        resync() {},
      } as never;
    },
    personalConnection: () =>
      ({ start() {}, dispose() {}, visibility() {}, online() {} }) as never,
  });
  services.start();
  await settle();
  // The prefetch: its chunk, then a pass.
  for (let n = 0; n < 4; n++) {
    for (const fn of timers.splice(0)) fn();
    await settle();
  }
  // The rooms come by the fake connection from here on, or by the data flow as in production (`live`).
  if (!more.live) dataflow = "off";
  await services.personal.refresh();
  await settle();
  return {
    services,
    saved,
    urls,
    sent,
    reads,
    link: () => link!,
    timers,
    refuse: (error: typeof refusal) => (refusal = error),
    account: (next: string) => (email = next),
    open: async (target: object = {}) => {
      services.actions.navigate({ roomId: ROOM, thread: "main", ...target });
      for (const fn of timers.splice(0)) fn();
      await settle();
    },
    seen: () => services.savedThread.read(ROOM, "main"),
  };
}
const state = (more: object = {}) =>
  ({
    t: "state",
    id: ROOM,
    me: ME,
    members: [ME, BRUNO],
    messages: [line(3, { thread: "main" })],
    epics: [],
    suggestions: [],
    online: [],
    book: { title: "Sala" },
    ...more,
  }) as unknown as RoomEvent;

test("the messages of a room that is not on this phone are there before its answer", async () => {
  const a = await app();
  await a.open();
  expect(a.seen()?.list.map((m) => m.id)).toEqual([1, 2, 3]);
  a.services.dispose();
});

test("without the flag, and on a computer: the loading screen as it was", async () => {
  for (const more of [{ flag: false }, { phone: false }]) {
    const a = await app(more);
    await a.open();
    expect(a.seen()).toBeNull();
    a.services.dispose();
  }
});

test("with the slide and no thread prefetch, as almost everyone: the loading screen as it was, and nothing is read ahead", async () => {
  const a = await app({ prefetch: false });
  expect(a.reads).toEqual([]);
  await a.open();
  expect(a.seen()).toBeNull();
  expect(a.reads).toEqual([]);
  a.link().onEvent(state());
  expect(a.services.rootRoom.read().phase).toBe("live");
  a.services.dispose();
});

test("a page that is not the chat, or that opens at a message, does not draw them", async () => {
  for (const target of [
    { threads: true },
    { messageId: 2 },
    { fileId: "f1" },
    { document: true },
  ]) {
    const a = await app();
    await a.open(target);
    expect(a.seen()).toBeNull();
    a.services.dispose();
  }
});

test("they are never saved as the room, and never a place to resume from", async () => {
  const a = await app();
  await a.open();
  expect(a.seen()).not.toBeNull();
  expect(a.services.rootRoom.read()).toMatchObject({
    room: null,
    phase: "loading",
  });
  expect(a.saved).toEqual([]);
  expect(a.urls).toHaveLength(1);
  expect(a.urls[0]).not.toContain("since=");
  a.services.dispose();
});

test("they open no room to send in or to be allowed by: no room scope until the server's room", async () => {
  const a = await app();
  await a.open();
  expect(a.seen()).not.toBeNull();
  expect(a.services.roomScope()).toBeNull();
  a.link().onEvent(state());
  expect(a.services.roomScope()?.roomId).toBe(ROOM);
  a.services.dispose();
});

test("the server's room replaces them: it has only what the server sent", async () => {
  const a = await app();
  await a.open();
  a.link().onEvent(state({ members: [ME] }));
  const { room, phase } = a.services.rootRoom.read();
  expect(phase).toBe("live");
  expect(room?.members).toEqual([ME]);
  a.services.dispose();
});

test("a room that refuses you takes them away at once, and trying again does not bring them back", async () => {
  for (const [end, phase] of [
    ["onRemoved", "removed"],
    ["onUnavailable", "unavailable"],
  ] as const) {
    const a = await app();
    await a.open();
    expect(a.seen()).not.toBeNull();
    a.link()[end]();
    // RoomStatus draws the refusal, not the loading screen, in this phase.
    expect(a.services.rootRoom.read().phase).toBe(phase);
    expect(a.seen()).toBeNull();
    a.services.actions.retryRoom();
    await settle();
    expect(a.seen()).toBeNull();
    a.services.dispose();
  }
});

test("the data flow asks a refused room again: its saved messages go at the first refusal", async () => {
  for (const error of [
    { code: ContentErrorCode.FORBIDDEN, message: "forbidden" },
    { code: ContentErrorCode.NOT_FOUND, message: "not found" },
    { code: -32603, message: "http 403" },
    { code: -32603, message: "http 404" },
  ]) {
    const a = await app({ live: true });
    a.refuse(error);
    const shown: boolean[] = [];
    const stop = a.services.savedThread.changed.subscribe(() =>
      shown.push(a.seen() !== null),
    );
    await a.open();
    expect(a.seen()).toBeNull();
    // The loading screen heard it.
    expect(shown.at(-1)).toBe(false);
    stop();
    a.services.dispose();
  }
  // No network is not a refusal: they stay.
  const a = await app({ live: true });
  a.refuse({ code: -32603, message: "network" });
  await a.open();
  expect(a.seen()).not.toBeNull();
  a.services.dispose();
});

test("a refused read says so to the loading screen", async () => {
  const a = await app();
  await a.open();
  let changes = 0;
  const stop = a.services.savedThread.changed.subscribe(() => void changes++);
  const before = changes;
  a.link().onRemoved();
  expect(changes).toBeGreaterThan(before);
  stop();
  a.services.dispose();
});

test("another account, or the end of the session, clears them", async () => {
  const a = await app();
  await a.open();
  expect(a.seen()).not.toBeNull();
  a.account(BRUNO);
  await a.services.personal.refresh();
  await settle();
  expect(a.seen()).toBeNull();
  a.services.dispose();
  expect(a.seen()).toBeNull();
});

const me = (more: object = {}) =>
  ({
    email: ME,
    books: [{ id: ROOM, title: "Sala", members: `${ME},${BRUNO}`, dm: 0 }],
    ...more,
  }) as never;
const window = (messages: Message[], account = ME) => ({
  account,
  room: ROOM,
  thread: THREAD,
  messages,
  acks: [],
});

test("only for the account that saved them, in a room it is in now", () => {
  expect(
    savedThread({ me: me(), window: window([line(1)], BRUNO) }),
  ).toBeNull();
  expect(
    savedThread({ me: me({ books: [] }), window: window([line(1)]) }),
  ).toBeNull();
  expect(
    savedThread({
      me: me({ books: [{ id: ROOM, members: BRUNO }] }),
      window: window([line(1)]),
    }),
  ).toBeNull();
});

test("they say nothing of the tasks, the doc or the files", () => {
  const { room } = savedThread({ me: me(), window: window([line(1)]) })!;
  expect(room.epics).toEqual([]);
  for (const key of ["files", "tasks", "doc", "full", "rev", "at", "counts"])
    expect(room).not.toHaveProperty(key);
});

test("they open where the room opens: at your first unread message, else at the end; a phone's screen of them", () => {
  const all = Array.from({ length: 60 }, (_, n) => line(n + 1));
  const end = savedThread({
    me: me(),
    window: window(all),
    readFrom: 60,
  })!;
  expect(end.unread).toBeNull();
  expect(end.list).toHaveLength(40);
  expect(end.list.at(-1)?.id).toBe(60);
  expect(end.previous?.id).toBe(20);
  const mine = all.map((m) => (m.id === 11 ? { ...m, author: ME } : m));
  const middle = savedThread({
    me: me(),
    window: window(mine),
    readFrom: 10,
  })!;
  expect(middle.unread).toEqual({ id: 12, count: 49 });
  expect(middle.list[0]?.id).toBe(9);
  // Not known: the end, as the room.
  expect(savedThread({ me: me(), window: window(all) })!.unread).toBeNull();
});

test("the loading screen stays one to look at: nothing in it takes text, and the messages are inert", async () => {
  const read = (name: string) =>
    Bun.file(`web/features/room-shell/${name}.svelte`).text();
  const [skeleton, thread] = await Promise.all([
    read("RoomSkeleton"),
    read("SavedThread"),
  ]);
  expect(skeleton).not.toMatch(/<(input|textarea)|contenteditable|<Composer/);
  expect(thread).toMatch(/use:land\s+inert/);
  // The chat gets actions that do nothing: no command leaves from here.
  expect(thread).not.toMatch(/services\.(actions|rootRoom)/);
});
