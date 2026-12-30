// The picture of a page that slides in on a phone (services `pagePreview`): when there is one, and
// that it changes nothing by itself. The route, the room and what you read change only when the page takes its place.
import { expect, test } from "bun:test";
import { get } from "svelte/store";
import type { HomeApi } from "../web/features/home/api";
import type { RoomEvent } from "../shared/room";
import { createApplicationServices } from "../web/features/application/services";
import type { ApplicationBrowser } from "../web/features/application/types";
import type { PageMotion } from "../web/features/navigation/motion";

const ME = "ana@example.com",
  ROOM = "aaaaaaaaaaaa";
const tick = () => new Promise((done) => setTimeout(done, 5));
type Slide = { motion: PageMotion; update(): void; first(): boolean };

async function app(
  more: { reads?: string[]; phone?: boolean; answered?: boolean } = {},
) {
  let href = "http://x/",
    entry: unknown = null,
    event = (_event: RoomEvent) => {};
  const slides: Slide[] = [],
    sent: unknown[] = [];
  const homeApi = new Proxy({} as HomeApi, {
    get: (_api, name) => async () => {
      if (name !== "me") throw new Error("offline");
      if (more.answered === false) return new Promise(() => {});
      return {
        email: ME,
        name: "Ana",
        books: [],
        waits: [],
        v: "1",
      };
    },
  });
  const write = (state: unknown, _title: string, url?: string | URL | null) => {
    entry = state;
    href = new URL(String(url), href).href;
  };
  const services = createApplicationServices({
    browser: {
      origin: "http://x",
      href: () => href,
      history: {
        get state() {
          return entry;
        },
        pushState: write,
        replaceState: write,
        back() {},
      },
      socketUrl: (path: string) => path,
      visible: () => true,
      listenVisibility: () => () => {},
      seen: () => true,
      listenSeen: () => () => {},
      listenPop: () => () => {},
      enqueue: queueMicrotask,
      slide: (motion, _ready, update, options) =>
        void slides.push({ motion, update, first: () => !!options.first?.() }),
      navigateDocument() {},
      reload() {},
      logoutPost: async () => ({ ok: true }),
      logoutWarning() {},
      logoutFailure() {},
      shellVersion: null,
      storage: null,
      phone: () => more.phone !== false,
      clock: { now: () => Date.now(), schedule: () => 0, cancel() {} },
    } as ApplicationBrowser,
    pwa: () =>
      ({
        account() {},
        beforeLogout: async () => {},
        dispose() {},
        alert() {},
      }) as never,
    homeApi,
    ...(more.reads
      ? {
          contentRpc: {
            call: async (method: string) => {
              more.reads!.push(method);
              return { ok: false, error: { code: 0 } };
            },
            batch: async () => [],
          } as never,
        }
      : {}),
    roomConnection: (options) => {
      event = options.onEvent as typeof event;
      return {
        start() {},
        dispose() {},
        send: (value: unknown) => (sent.push(value), true),
        resync() {},
      };
    },
    personalConnection: () =>
      ({ start() {}, dispose() {}, visibility() {}, online() {} }) as never,
  });
  services.start();
  await tick();
  services.actions.navigate({ roomId: ROOM, threads: true });
  slides.shift()?.update();
  event({
    t: "state",
    id: ROOM,
    me: ME,
    members: [ME],
    messages: [1, 2].map((id) => ({
      id,
      thread: "t1",
      author: "bruno@example.com",
      ts: id,
      text: `line ${id}`,
    })),
    epics: [{ id: "t1", title: "Tema", tasks: [] }],
    suggestions: [],
    acks: [],
    online: [],
    book: { title: "Sala" },
  } as unknown as RoomEvent);
  sent.length = 0;
  return {
    services,
    slides,
    sent,
    picture: () => get(services.pagePreview),
    thread: () => {
      const { route } = get(services.state);
      return route.kind === "room" ? route.target.thread : null;
    },
  };
}

test("the picture changes no route and sends nothing, and it goes when the thread opens", async () => {
  const { services, slides, sent, picture, thread } = await app();
  const before = thread();
  services.actions.navigate({ roomId: ROOM, thread: "t1" });
  expect(picture()).toBeNull();
  expect(slides[0]!.first()).toBe(true);
  expect(picture()).toMatchObject({ roomId: ROOM, thread: "t1" });
  expect(picture()!.saved!.list.map((message) => message.id)).toEqual([1, 2]);
  expect(thread()).toBe(before);
  await tick();
  expect(sent).toEqual([]);
  slides[0]!.update();
  expect(picture()).toBeNull();
  expect(thread()).toBe("t1");
  services.dispose();
});

test("a newer navigation takes the picture away, and the old one can not bring it back", async () => {
  const { services, slides, picture, thread } = await app();
  services.actions.navigate({ roomId: ROOM, thread: "t1" });
  slides[0]!.first();
  expect(picture()).not.toBeNull();
  services.actions.navigate({ roomId: ROOM, thread: "t1", messageId: 1 });
  expect(picture()).toBeNull();
  expect(slides[0]!.first()).toBe(false);
  slides[0]!.update();
  expect(thread()).not.toBe("t1");
  services.dispose();
});

test("a link to a message has no picture: it opens at that message", async () => {
  const { services, slides, picture } = await app();
  services.actions.navigate({ roomId: ROOM, thread: "t1", messageId: 1 });
  expect(slides[0]!.first()).toBe(false);
  expect(picture()).toBeNull();
  services.dispose();
});

test("before /api/me answers, a page slides, with no picture: whose copy of the room it is, is not known", async () => {
  const { services, slides, picture, thread } = await app({ answered: false });
  services.actions.navigate({ roomId: ROOM, thread: "t1" });
  expect(slides).toHaveLength(1);
  expect(slides[0]!.first()).toBe(false);
  expect(picture()).toBeNull();
  slides[0]!.update();
  expect(thread()).toBe("t1");
  services.dispose();
});

test("a computer has no slide and no picture", async () => {
  const { services, slides, picture, thread } = await app({ phone: false });
  services.actions.navigate({ roomId: ROOM, thread: "t1" });
  expect(slides).toHaveLength(0);
  expect(picture()).toBeNull();
  expect(thread()).toBe("t1");
  services.dispose();
});

test("the picture is what the room has, and nothing is read for it", async () => {
  const reads: string[] = [];
  const { services, slides, picture, thread } = await app({ reads });
  reads.length = 0;
  services.actions.navigate({ roomId: ROOM, thread: "t1" });
  expect(slides[0]!.first()).toBe(true);
  expect(picture()!.saved!.list.map((message) => message.id)).toEqual([1, 2]);
  expect(reads).toEqual([]);
  slides[0]!.update();
  expect(picture()).toBeNull();
  expect(thread()).toBe("t1");
  services.dispose();
});

test("the foot bar's Inbox slides the thread out, over it in the history, wherever the thread came from", async () => {
  const { services, slides } = await app();
  services.actions.navigate({ roomId: ROOM, thread: "t1" });
  slides.shift()!.update();
  services.actions.upHome();
  expect(slides).toHaveLength(1);
  expect(slides[0]!.motion).toBe("out");
  slides[0]!.update();
  expect(get(services.state).route).toEqual({ kind: "home" });
  services.dispose();
});
