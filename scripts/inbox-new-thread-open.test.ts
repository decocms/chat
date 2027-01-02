// A thread that is newer than this device's copy of its room (the Inbox lists it first): it opens. "Esta thread não
// existe mais." only when a room state read after you asked for the thread does not have it.
import { afterEach, expect, test } from "bun:test";
import type { HomeApi } from "../web/features/home/api";
import type { RoomNotice } from "../web/features/home/connection";
import type { ApplicationRoomIntent } from "../web/features/application/types";
import type { RoomTarget } from "../web/features/home/model";
import type { Room } from "../shared/room";
import { paneFocus } from "../web/features/room-layout/focus";
import type { ContentRpcClient } from "../shared/contentRpc";
import { STUDIO_SESSION_HEADER, type Connection } from "../shared/schemas";
import type { RoomCache } from "../web/features/room-cache/store";
import { createEvent } from "../web/lib/event";
import { createApplicationServices } from "../web/features/application/services";
import { createRoomResources } from "../web/features/application/roomResources";
import { createRoomScope } from "../web/features/room-scope/controller";
import type {
  RoomScope,
  RoomScopePresentation,
} from "../web/features/room-scope/types";
import { createRoomLayout } from "../web/features/room-layout/controller";
import { paneFocus } from "../web/features/room-layout/focus";
import type { RoomLayoutController } from "../web/features/room-layout/types";
import { entryPlace } from "../web/features/navigation/back";
import { snackbar } from "../web/features/snackbar/store";
import {
  createAppConsent,
  questionBeforeOpening,
} from "../web/features/apps/consent";
import { createRoomAppTools } from "../web/features/apps/tools";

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

/** The room's layout, only what the room asks of it here: which pane it opens. */
function layoutOf(panes: string[], more: Partial<RoomLayoutController> = {}) {
  const view = {
    pane: "people",
    sheet: null,
    documentVisible: false,
    mobile: false,
    sidebarCollapsed: false,
  };
  const known: Record<string, unknown> = {
    state: { current: view, peek: () => view },
    layer: { current: null, peek: () => null },
    changed: createEvent(),
    read: () => view,
    setPane: (pane: string, how?: { open?: boolean }) =>
      void (how?.open && panes.push(pane)),
    deferNavigation: () => false,
    consumePop: () => false,
    takeSheetEntry: () => false,
    ...more,
  };
  return new Proxy(known, {
    get: (own, name: string) => own[name] ?? (() => () => {}),
  }) as unknown as RoomLayoutController;
}
async function app(
  more: {
    persist?: false;
    scope?: true;
    phone?: true;
    /** Takes each page's slide, and runs it when it is ready. */
    slide?: (ready: () => void) => void;
    layout?: Partial<RoomLayoutController>;
    href?: string;
    fetcher?: (url: string, init: RequestInit) => Promise<Response>;
  } = {},
) {
  let href = more.href ?? "http://x/",
    entry: unknown = null,
    online = true,
    popped = () => {},
    timer = 0,
    notify = (_notice: RoomNotice) => {},
    live = (_book: string, _event: unknown) => {};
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
      phone: () => !!more.phone,
      ...(more.slide
        ? {
            slide: (_motion: unknown, _read: unknown, ready: () => void) =>
              more.slide!(ready),
          }
        : {}),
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
          people: [],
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
      onLive?: (book: string, event: unknown) => void;
    }) => {
      live = (book, event) => options.onLive?.(book, event);
      notify = (notice) => options.onRoom?.(notice);
      return { start() {}, dispose() {}, visibility() {}, online() {} };
    }) as never,
  });
  // The room's view (RoomShell): it is there while the room is drawn, and takes each place to open.
  let detach = () => {},
    drawn: number | null = null,
    scene: RoomScope | null = null;
  const panes: string[] = [],
    resources = createRoomResources();
  const look = () => {
    const scope = services.roomScope();
    if ((scope?.roomGeneration ?? null) === drawn) return;
    drawn = scope?.roomGeneration ?? null;
    detach();
    detach = () => {};
    // The room's own controller, as RoomScene makes it.
    if (scope && more.scope) {
      const own = createRoomScope({
        services: {
          ...services,
          t: (text: string) => text,
          language: "pt",
          locale: "pt-BR",
        } as never,
        resources,
        layout: layoutOf(panes, more.layout),
        browser: {
          origin: "http://x",
          href: () => href,
          historyState: () => entry,
          history: { pushState() {}, replaceState() {}, back() {} },
          storage: null,
          fetcher: async (url, init = {}) =>
            more.fetcher?.(String(url), init) ??
            new Response("{}", { status: 503 }),
          iosStandalone: false,
          phone: () => false,
          visible: () => true,
          listenVisibility: () => () => {},
          openExternal() {},
          awarenessColor: () => "#000000",
          clock: { schedule: put, cancel: (id) => timers.delete(id as number) },
          enqueue: queueMicrotask,
        },
      });
      scene = own;
      detach = () => {
        scene = null;
        own.dispose();
      };
    } else if (scope)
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
  const unlook = services.rootRoom.published.on(() => queueMicrotask(look));
  queueMicrotask(look);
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
    /** The address, and its place in the app's history (navigation/back.ts): a page in another's place keeps it. */
    page: () => ({ path: href.replace("http://x", ""), at: entryPlace(entry) }),
    panes,
    /** The links of the room's messages. */
    rich: () => scene!.state.peek()!.viewer.actions!,
    /** The room's controller, also to read it after the room closed. */
    scene: () => scene!,
    /** What the room gives to its view. */
    view: () => scene!.state.peek()!,
    /** How many times the room was drawn. */
    draws: () => scene!.state.peek()!.chatRevision,
    attachChat: (element: HTMLElement) => scene!.attachChat(element),
    /** A live event of the open room (/realtime). */
    async live(event: unknown) {
      live(ROOM, event);
      await settle();
    },
    /** The room was open here, and you went back to the Inbox. */
    async visited() {
      await go({ roomId: ROOM, thread: "main" });
      expect(services.rootRoom.read().phase).toBe("live");
      await go("/");
      intents.length = reads.length = 0;
    },
    end() {
      unlook();
      detach();
      resources.dispose();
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
      // The background read waits 100 ms for the rest of a burst: the person was faster, so the copy has no such thread.
      const copy = a.saved.get(ROOM)!;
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

test("a new thread that the background read brought draws from the saved room", async () => {
  const a = await app();
  await a.visited();
  await a.newThread();
  // PREFETCH_WAIT_MS (ws-me-dataflow/dataflow.ts), in real time.
  await new Promise((done) => realTimeout(done, 130));
  // The room's view does this when it goes (services.ts appsAuthority); there is no view here.
  a.services.rootRoom.cache.delete(ROOM);
  const copy = a.saved.get(ROOM)!;
  expect(copy.messages.map((m) => m.id)).toContain(3);
  expect(copy.epics.map((e) => e.id)).toContain(NEW);
  // No answer comes: what is on screen is the copy.
  a.network(false);
  await a.go({ roomId: ROOM, thread: NEW, inbox: true });
  expect(a.room().phase).toBe("cached");
  expect(a.room().thread).toBe(NEW);
  expect(gone(a.intents)).toEqual([]);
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

/** What the snackbar says while `run` runs. */
async function said(run: () => Promise<void>) {
  const texts: string[] = [];
  const notice = snackbar.notice.bind(snackbar),
    own = snackbar.notice;
  snackbar.notice = ((text: string, ...rest: [number]) => {
    texts.push(text);
    return notice(text, ...rest);
  }) as typeof own;
  try {
    await run();
  } finally {
    snackbar.notice = own;
  }
  return texts;
}

test("an agent opens the doc of a thread that the open room does not have yet: the thread opens with its doc", async () => {
  const a = await app({ scope: true });
  await a.go({ roomId: ROOM, thread: OLD });
  expect(a.room().phase).toBe("live");
  a.panes.length = a.reads.length = 0;
  // The room missed the thread (realtime was down when it was made). The server checks the thread before it sends this.
  a.server.epics = [...a.server.epics, epic(NEW)];
  a.server.rev = 2;
  const texts = await said(() => a.live({ t: "openDoc", epic: NEW }));
  expect(texts).toEqual([]);
  expect(a.room().thread).toBe(NEW);
  expect(a.panes).toContain("doc");
  expect(a.reads).toHaveLength(1);
  // A thread that it has: no read.
  await a.live({ t: "openDoc", epic: OLD });
  expect(a.room().thread).toBe(OLD);
  expect(a.reads).toHaveLength(1);
  // Deleted before the event came.
  expect(await said(() => a.live({ t: "openDoc", epic: "dead" }))).toEqual([
    "Esta thread não existe mais.",
  ]);
  expect(a.room().thread).toBe("main");
  a.end();
});

test("a thread link in a room drawn from its saved copy waits for the server's state", async () => {
  const a = await app({ scope: true });
  await a.visited();
  await a.newThread();
  a.network(false);
  await a.go({ roomId: ROOM, thread: OLD });
  expect(a.room().phase).toBe("cached");
  const texts = await said(async () => {
    a.rich().navigateRich!({ kind: "thread", id: NEW });
    await settle();
    expect(a.room().phase).toBe("loading");
    a.network(true);
    await a.later(5_000);
  });
  expect(texts).toEqual([]);
  expect(a.room().thread).toBe(NEW);
  a.end();
});

test("the room's notices go with the room, not only the last one", async () => {
  const a = await app({ scope: true });
  await a.go({ roomId: ROOM, thread: "main" });
  const { notice } = a.view().header.vb,
    left = () => snackbar.state.peek().map((snack) => snack.text);
  notice!("Thread deletada", { label: "Desfazer", run: () => {} });
  notice!("Copiado");
  expect(left()).toEqual(["Copiado", "Thread deletada"]);
  await a.go("/");
  expect(left()).toEqual([]);
  a.end();
});

test("Feito goes to the server after you left the thread", async () => {
  const a = await app({ scope: true }),
    sent: string[] = [];
  a.services.rooms.resolve = ((_room: string, ref: string) => {
    sent.push(ref);
    return Promise.resolve(true);
  }) as never;
  await a.go({ roomId: ROOM, thread: "main" });
  const { resolveWait } = a.view().composer!;
  await a.go({ roomId: ROOM, thread: OLD });
  await resolveWait!("m1");
  expect(sent).toEqual(["m1"]);
  await a.go("/");
  await resolveWait!("m2");
  expect(sent).toEqual(["m1", "m2"]);
  a.end();
});

// The phone's foot bar (RoomHeader): Threads and Chat (Gimenes, deco.chat msg 12268).
test("a phone, in a thread: Threads goes to the room over the thread, and Chat is then the room's main chat", async () => {
  const a = await app({ scope: true, phone: true });
  await a.go({ roomId: ROOM, thread: OLD });
  const { at } = a.page();
  a.view().header.onopenside();
  await settle();
  expect(a.page()).toEqual({ path: `/b/${ROOM}?threads=1`, at: at + 1 });
  expect(a.room().thread).toBe("main");
  a.view().header.onopenside(false);
  await settle();
  // In the list's place: Back from the main chat is the thread too.
  expect(a.page()).toEqual({ path: `/b/${ROOM}`, at: at + 1 });
  expect(a.room().thread).toBe("main");
  a.view().header.onopenside();
  await settle();
  expect(a.page()).toEqual({ path: `/b/${ROOM}?threads=1`, at: at + 1 });
  await a.pop(`/b/${ROOM}?t=${OLD}`);
  expect(a.room().thread).toBe(OLD);
  a.end();
});

test("a file tapped while Back waits for its slide does not open, and the page changes", async () => {
  let held = false;
  const slides: (() => void)[] = [];
  const a = await app({
    scope: true,
    phone: true,
    slide: (ready) => (held ? void slides.push(ready) : ready()),
  });
  await a.go({ roomId: ROOM });
  await a.go({ roomId: ROOM, thread: OLD });
  const file = () => a.view().viewer.controller.state.peek().open;
  held = true;
  await a.pop(`/b/${ROOM}?threads=1`);
  a.rich().openFile("0f" as never);
  expect(file()).toBe(false);
  slides.pop()!();
  await settle();
  expect(a.room().thread).toBe("main");
  // The page that came opens it.
  a.rich().openFile("0f" as never);
  expect(file()).toBe(true);
  a.end();
});

test("a phone, in a thread with its Doc open: Threads closes the Doc first, then goes to the room", async () => {
  let sheet: "doc" | null = "doc",
    closing = false,
    then = () => {};
  const a = await app({
    scope: true,
    phone: true,
    layout: {
      read: () =>
        ({
          pane: "doc",
          sheet,
          documentVisible: true,
          mobile: true,
        }) as ReturnType<RoomLayoutController["read"]>,
      closeSheet() {
        sheet = null;
        closing = true;
      },
      // The Doc's own history entry closes with a Back that ends later.
      deferNavigation: (callback) => closing && ((then = callback), true),
    },
  });
  await a.go({ roomId: ROOM, thread: OLD });
  const before = a.page();
  a.view().header.onopenside();
  await settle();
  expect(sheet).toBeNull();
  expect(a.page()).toEqual(before);
  closing = false;
  then();
  await settle();
  expect(a.page()).toEqual({
    path: `/b/${ROOM}?threads=1`,
    at: before.at + 1,
  });
  a.end();
});

test("a room opened by itself after one of its threads: its threads list on a phone, that thread on a computer", async () => {
  for (const phone of [true, undefined] as const) {
    const a = await app({ phone });
    await a.go({ roomId: ROOM, thread: OLD });
    await a.go("/");
    await a.go({ roomId: ROOM });
    expect(a.page().path).toBe(
      phone ? `/b/${ROOM}?threads=1` : `/b/${ROOM}?t=${OLD}`,
    );
    expect(a.room().thread).toBe(phone ? "main" : OLD);
    a.end();
  }
});

// The openings of a linked server's app: here because they need the same real room scope.
const BOARD = "b".repeat(12),
  OTHER = "c".repeat(12);
/** A linked server as the room's list shows it. */
const linked = (id: string, title: string): Connection => ({
  id,
  title,
  host: `${title.toLowerCase()}.example.test`,
  scope: "room",
  owner: "bia@example.com",
  mine: false,
  created_at: 1,
  auth: "identity",
  signed_in: false,
  apps: [{ tool: "move", title: "Move", description: "", screen: true }],
  tools: [{ name: "move", description: "", read_only: false, app: true }],
  context: {},
});
const board = { ...linked(BOARD, "Board"), studio_session: true };
const t = (text: string, vars: Record<string, string | number> = {}) =>
  text.replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name]));

test("an app whose calls carry the Studio session asks first, but not from the room's list or a pin", async () => {
  const sent: { path: string; session: boolean }[] = [];
  const tool = { name: "move", title: "Move" };
  const a = await app({
    scope: true,
    // Someone sent this address: the page loads on it.
    href: `http://x/b/${ROOM}#app:${BOARD}/move?id=1`,
    fetcher: async (url, init) => {
      sent.push({
        path: url.split("/connections")[1]!,
        session: new Headers(init.headers).has(STUDIO_SESSION_HEADER),
      });
      return Response.json({
        ...(url.includes("/ui") ? { html: "x", tool } : {}),
        ...(url.endsWith("/call") ? { result: {} } : {}),
        ok: true,
        connection: url.endsWith("/refresh") ? board : null,
        connections: [board, linked(OTHER, "Other")],
      });
    },
  });
  /** What the app's frame asks before its first request (AppFrame.svelte). */
  const asked = () => {
    const opened = a.view().apps.owner.state.peek(),
      { target, chosen, requireOpeningConsent: always } = opened,
      connection = opened.connections!.find((c) => c.id === target!.connection);
    return questionBeforeOpening(t, target!, connection, { always, chosen });
  };
  const question = {
    what: "usar move em Board (board.example.test)",
    detail:
      'Abrir este app pode executar ferramentas na sua conta.\n{"id":"1"}',
  };
  expect(asked()).toEqual(question);
  // Only the room's list was read: nothing went to a server.
  expect(new Set(sent.map(({ path }) => path))).toEqual(new Set([""]));

  const args = { id: "1" };
  const openings: [(connection: string) => unknown, string[]][] = [
    // An address, followed inside the app.
    [
      (connection) =>
        a.go({ roomId: ROOM, app: { connection, tool: "move", args } }),
      [BOARD],
    ],
    // A card or an app in a message.
    [
      (connection) =>
        a.view().chat!.actions.openApp!({ connection, tool: "move", args }),
      [BOARD],
    ],
    // "Abrir no painel Apps" in a document.
    [
      (connection) =>
        a.view().documentPane.props.openApp!({
          connection,
          tool: "move",
          args,
        }),
      [BOARD],
    ],
    // An agent's app_open: every server, as before.
    [
      (connection) => a.live({ t: "openApp", ref: `${connection}/move?id=1` }),
      [BOARD, OTHER],
    ],
    // A pin.
    [
      (connectionId) =>
        a.view().sidebar.onopenpinapp({ connectionId, tool: "move", args }),
      [],
    ],
  ];
  for (const [open, asks] of openings)
    for (const connection of [BOARD, OTHER]) {
      a.view().apps.owner.back();
      await open(connection);
      await settle();
      expect(a.view().apps.owner.state.peek().target).toEqual({
        connection,
        tool: "move",
        args,
      });
      expect(asked() !== null).toBe(asks.includes(connection));
    }

  // The requests that may carry it say so: the person's own act, and what they chose or allowed.
  sent.length = 0;
  const { api } = a.view().apps,
    signal = new AbortController().signal;
  await api.call(BOARD, "move", {}, signal, true);
  await api.ui(BOARD, "move", signal, true);
  await api.refresh(BOARD, signal);
  await api.create("https://board.example.test/mcp", "room", signal);
  await api.ui(OTHER, "move", signal, false);
  expect(sent).toEqual([
    { path: `/${BOARD}/call`, session: true },
    { path: `/${BOARD}/ui?tool=move`, session: true },
    { path: `/${BOARD}/refresh`, session: true },
    { path: "", session: true },
    { path: `/${OTHER}/ui?tool=move`, session: false },
  ]);
  await api.call(OTHER, "move", {}, signal, false);
  expect(sent.at(-1)).toEqual({ path: `/${OTHER}/call`, session: false });
  a.end();
});

test("a room app's question names the server's host, and says when its text was cut", async () => {
  const consent = createAppConsent(() => true),
    calls: unknown[][] = [];
  const tool = createRoomAppTools({
    room: () => ({ me: ME, members: [ME] }) as unknown as Room,
    current: () => true,
    ask: consent.ask,
    connections: async () => [board],
    call: async (...call: unknown[]) => {
      calls.push(call);
      return { content: [] };
    },
    t,
  } as unknown as Parameters<typeof createRoomAppTools>[0]);
  for (const text of ["short", "long".repeat(200)]) {
    const args = { text };
    const done = tool("deco_chat_call_connection", {
      connection_id: BOARD,
      tool: "move",
      arguments: args,
    });
    await settle();
    const question = consent.question.peek()!;
    expect(question).toEqual({
      what: "usar move em Board (board.example.test)",
      detail: JSON.stringify(args).slice(0, 600),
      cut: text !== "short",
    });
    expect(calls).toEqual([]);
    consent.choose(question, true);
    await done;
    expect(calls.splice(0)).toEqual([[BOARD, "move", args, true]]);
  }
});

test("the doc's mode and Expand draw the room again one time each, and the same again draws nothing", async () => {
  const a = await app({ scope: true });
  await a.go({ roomId: ROOM });
  let drawn = a.view().chatRevision;
  /** How many times the room was drawn in this step. */
  const draws = async (step: () => void) => {
    step();
    await settle();
    const times = a.view().chatRevision - drawn;
    drawn = a.view().chatRevision;
    return times;
  };
  const doc = a.view().documentPane.owner;
  const seen = [
    await draws(() => doc.mode("edit")),
    await draws(() => doc.mode("edit")),
    await draws(() => paneFocus.set(true)),
    await draws(() => paneFocus.set(true)),
    await draws(() => doc.mode("preview")),
    await draws(() => paneFocus.set(false)),
  ];
  a.end();
  expect(seen).toEqual([1, 0, 1, 0, 1, 1]);
});

test("news of the room that opens its Doc: first the news is drawn, then the layout and its pane", async () => {
  // A thread with no messages opens with its Doc beside it (room-scope `sync`), while the room takes the news in.
  const geometry = {
    pane: "people",
    sheet: null,
    documentVisible: false,
    mobile: false,
    sidebarCollapsed: false,
    active: true,
  };
  let view = geometry;
  const changed = createEvent<void>();
  const a = await app({
    scope: true,
    layout: {
      changed: changed as never,
      read: () => view as never,
      revealDocument() {
        view = { ...view, pane: "doc", documentVisible: true };
        changed.tell();
      },
    },
  });
  a.server.epics = [epic(OLD), epic("empty")];
  await a.go({ roomId: ROOM });
  a.services.actions.selectPane("people");
  await settle();
  const log: string[] = [];
  let pane = a.services.state.peek().pane;
  const first = a.draws();
  const end = a.services.changed.on((next) => {
    // What is drawn when the pane changes: the news, and nothing of the layout yet.
    if (next.pane !== pane)
      log.push(`pane ${next.pane}, drawn ${a.view().header.thread}`);
    pane = next.pane;
  });
  a.services.actions.selectThread("empty");
  expect(log).toEqual(["pane doc, drawn empty"]);
  expect(a.draws() - first).toBe(5);
  end();
  a.end();
});

test("a move is told in the click: the room before closes, the route, then the room that opens", async () => {
  const a = await app();
  await a.go({ roomId: ROOM });
  const log: string[] = [],
    start = a.services.state.peek().navigationGeneration;
  const ends = [
    a.services.changed.on((next) =>
      log.push(
        `state ${next.route.kind} ${next.navigationGeneration - start} ${next.sessionDenied} ${next.lifecycle}`,
      ),
    ),
    a.services.rootRoom.published.on((next) => log.push(`room ${next.phase}`)),
  ];
  log.length = 0;
  a.services.actions.navigate("/");
  expect(log.splice(0)).toEqual([
    "room idle",
    "state room 0 false started",
    "state home 1 false started",
  ]);
  a.services.actions.navigate({ roomId: ROOM });
  expect(log).toEqual([
    "room idle",
    "state home 1 false started",
    "state room 2 false started",
    "room idle",
    "room cached",
  ]);
  for (const end of ends) end();
  a.end();
  expect(a.services.state.peek().lifecycle).toBe("disposed");
});

const roomLayout = () =>
  createRoomLayout({
    scopeKey: ROOM,
    current: () => true,
    onDocumentClosed() {},
    browser: {
      href: () => `http://x/b/${ROOM}`,
      state: () => null,
      history: { pushState() {}, replaceState() {}, back() {} },
      storage: null,
      schedule: () => 0,
      cancel() {},
      enqueue: (callback) => callback(),
    },
  });
test("the layout of the open room: the room draws it in the same tick, and a pane goes to the services", async () => {
  const layout = roomLayout();
  const a = await app({ scope: true, layout });
  await a.go({ roomId: ROOM, thread: "main" });
  const shown = () => [
    a.view().toolbar.pane,
    !!a.view().sidebar.onpin,
    a.services.state.peek().pane,
  ];
  const drawn: unknown[] = [];
  const first = a.view();
  layout.setPane("files", { open: true });
  drawn.push(shown());
  layout.toggleDocument();
  layout.toggleSidebar();
  drawn.push(shown());
  // The same pane again draws nothing.
  const last = a.view();
  layout.setPane("files", { quiet: true });
  drawn.push(a.view() === last, last === first);
  // Expand: what you write goes to the chat or to the doc's thread, so the room draws at once too.
  layout.setPane("doc", { open: true });
  const beside = a.view();
  paneFocus.set(true);
  drawn.push(a.view() === beside);
  paneFocus.set(false);
  // The services choose a pane (a link): the layout follows at once.
  a.services.actions.selectPane("people");
  drawn.push(layout.read().pane, shown());
  a.end();
  expect(drawn).toMatchInlineSnapshot(`
    [
      [
        "files",
        false,
        "files",
      ],
      [
        "files",
        true,
        "files",
      ],
      true,
      false,
      false,
      "people",
      [
        "people",
        true,
        "people",
      ],
    ]
  `);
  const ended = layout.read().pane;
  layout.setPane("apps", { open: true });
  expect(ended).toBe("people");
});

test("a thread with no message yet opens its Doc while the room takes the news in: the thread is drawn, then the layout", async () => {
  const layout = roomLayout();
  const a = await app({ scope: true, layout });
  a.server.messages = [message(1, "main")];
  await a.go({ roomId: ROOM, thread: "main" });
  // You close the Doc for this room only: what is kept says open.
  layout.concealDocument();
  const first = a.draws();
  await a.go({ roomId: ROOM, thread: OLD });
  const drawn = [
    a.view().header.thread,
    layout.read().documentVisible,
    a.draws() - first,
  ];
  a.end();
  expect(drawn).toEqual([OLD, true, 3]);
});

test("a change of the layout: the room measures the chat before the next line, so before the page moves", async () => {
  const real = {
    ResizeObserver: globalThis.ResizeObserver,
    MutationObserver: globalThis.MutationObserver,
  };
  class Observer {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Object.assign(globalThis, {
    ResizeObserver: Observer,
    MutationObserver: Observer,
  });
  const layout = roomLayout();
  const a = await app({ scope: true, layout });
  await a.go({ roomId: ROOM, thread: "main" });
  const log: string[] = [];
  let last = a.view();
  const chat = {
    isConnected: true,
    clientHeight: 600,
    scrollTop: 0,
    get scrollHeight() {
      log.push(a.view() === last ? "measured" : "measured after the draw");
      return 2000;
    },
    children: [],
    firstElementChild: null,
    getClientRects: () => [{}],
    getBoundingClientRect: () => ({ top: 0, bottom: 600 }),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {},
    scrollTo() {},
    ownerDocument: { defaultView: null },
  };
  const detach = a.attachChat(chat as unknown as HTMLElement);
  /** What the room does in the tick of `change`, each thing once, and what it does after. */
  const during = async (change: () => void) => {
    const did = () => {
      const drawn = a.view() !== last;
      last = a.view();
      return [...new Set(log.splice(0)), ...(drawn ? ["drawn"] : [])];
    };
    did();
    change();
    const now = did();
    await settle();
    return { now, later: did() };
  };
  try {
    const once = { now: ["measured", "drawn"], later: [] };
    expect(await during(() => layout.toggleDocument())).toEqual(once);
    expect(await during(() => layout.toggleSidebar())).toEqual(once);
    layout.setPane("doc", { open: true });
    expect(await during(() => paneFocus.set(true))).toEqual(once);
    expect(await during(() => paneFocus.set(false))).toEqual(once);
  } finally {
    paneFocus.set(false);
    detach();
    a.end();
    Object.assign(globalThis, real);
  }
});

/** The state of a session, as its owner changes it. */
type Owned = {
  update(change: (value: Record<string, unknown>) => unknown): void;
};

/** An open room, and what can happen to it from outside of its own events. */
async function midway() {
  const view = {
    pane: "people",
    sheet: null,
    documentVisible: false,
    mobile: false,
    sidebarCollapsed: false,
  };
  let happens: (() => void) | null = null,
    drawn = 0,
    early = 0,
    then: RoomScopePresentation | null = null;
  const a = await app({
    scope: true,
    layout: {
      // The room asks for its layout while it gives an event to its sessions: some of them have it, and some do not.
      read: (() => {
        const now = happens;
        happens = null;
        if (now) {
          now();
          early = (a.scene().state.peek()?.chatRevision ?? drawn) - drawn;
          // The first thing that runs after the room took the event.
          queueMicrotask(() => (then = a.scene().state.peek()));
        }
        return view;
      }) as never,
    },
  });
  await a.go({ roomId: ROOM });
  const apps = a.view().apps.owner.state as unknown as Owned,
    agents = a.view().trigger!.owner,
    company = a.services.navigation.company as unknown as Owned;
  const scope = a.scene(),
    roster = [{ email: ME, name: "novo", agent_id: "one" }];
  return {
    a,
    outside: {
      apps: () => apps.update((s) => ({ ...s, url: "https://x" })),
      // As the session does it: its state, then the word to who listens (agents/room.ts `update`).
      agents: () => {
        (agents.state as unknown as Owned).update((s) => ({
          ...s,
          data: { claude_on: false, sandboxes: [], agents: [], roster },
        }));
        (agents.changed as unknown as { tell(value: unknown): void }).tell(
          agents.state.peek(),
        );
      },
      company: () => company.update(() => [{ id: "other", title: "Outra" }]),
      me: () => a.services.personal.alerted(ROOM, OLD),
      // Not from a state: its session asks for the draw itself.
      file: () =>
        void scope.actions.openSideFile({
          id: "f",
          name: "f.txt",
          type: "text/plain",
          size: 1,
          ts: 1,
        }),
    },
    /** A message of an agent comes, and `during` happens before all the sessions of the room have it. */
    async message(id: number, during: () => void) {
      drawn = a.view().chatRevision;
      happens = during;
      const line = { ...message(id, "main"), agent_id: "one" };
      await a.live({
        t: "msg",
        m: { ...line, agent_name: "velho", kind: "agent" },
      });
      expect(happens).toBeNull();
      return {
        early,
        now: then?.chat?.room.messages.find((m) => m.id === id)?.agent_name,
        draws: (a.scene().state.peek()?.chatRevision ?? drawn) - drawn,
      };
    },
  };
}

// `draws` is the most that a person's device did before; one draw that has it all is better.
for (const [what, name, draws] of [
  ["apps", "velho", 1],
  ["agents", "novo", 2],
  ["company", "velho", 1],
  ["me", "velho", 2],
  ["file", "velho", 1],
] as const)
  test(`news of ${what} in the middle of a room's event: drawn after it, whole, in the same tick`, async () => {
    const { a, outside, message } = await midway();
    const seen = await message(10, outside[what]);
    a.end();
    expect(seen).toMatchObject({ early: 0, now: name });
    expect(seen.draws).toBeGreaterThan(0);
    expect(seen.draws).toBeLessThanOrEqual(draws);
  });

test("news from outside of the room's events: each draws the room one time, the apps' none", async () => {
  const { a, outside } = await midway();
  const seen: Record<string, number> = {};
  for (const [what, happen] of Object.entries(outside)) {
    const before = a.view().chatRevision;
    happen();
    await settle();
    seen[what] = a.view().chatRevision - before;
  }
  a.end();
  expect(seen).toEqual({ apps: 0, agents: 1, company: 1, me: 1, file: 1 });
});

test("a closed room: its readers have nothing, and late news draws nothing", async () => {
  const { a, outside } = await midway();
  const scope = a.scene(),
    pinned = a.view().sidebar.activePinApp!;
  a.end();
  expect(scope.current()).toBe(false);
  expect(scope.state.peek()).toBeNull();
  for (const happen of Object.values(outside)) happen();
  await settle();
  expect(scope.state.peek()).toBeNull();
  expect(pinned.peek()).toBeNull();
});

test("the room closes in the middle of its own event: nothing of it is drawn after", async () => {
  const { a, message } = await midway();
  const scope = a.scene();
  const seen = await message(10, () => scope.dispose());
  const last = scope.state.peek();
  a.end();
  expect(seen).toMatchObject({ early: 0, now: undefined, draws: 0 });
  expect(last).toBeNull();
});

test("the app's state takes a pane: the layout has it in that same change, before the room's own target", async () => {
  const layout = roomLayout();
  const a = await app({ scope: true, layout });
  await a.go({ roomId: ROOM, thread: "main" });
  const next = layout.read().pane === "people" ? "files" : "people",
    seen: string[] = [];
  // Hears the change after the room.
  const end = a.services.changed.on(() => seen.push(layout.read().pane));
  a.services.actions.selectPane(next);
  end();
  a.end();
  expect(seen[0]).toBe(next);
});

test("the pin of the open app is marked while the side panel shows it, in the tick of the layout's change", async () => {
  const layout = roomLayout();
  const a = await app({ scope: true, layout });
  await a.go({ roomId: ROOM, thread: "main" });
  const pinned = a.view().sidebar.activePinApp!,
    target = { connection: "room", tool: "move" };
  layout.concealDocument();
  (a.view().apps.owner.state as unknown as Owned).update((state) => ({
    ...state,
    target,
  }));
  await settle();
  const seen = [pinned.peek()];
  layout.setPane("apps");
  layout.revealDocument();
  seen.push(pinned.peek());
  layout.concealDocument();
  seen.push(pinned.peek());
  a.end();
  expect(seen).toEqual([null, target, null]);
});
