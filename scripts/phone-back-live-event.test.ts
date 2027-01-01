// A phone's Back: the address is the list's before the slide starts. An event of the room
// in that moment must leave the room on screen, because the browser's picture of the page is still to come.
import { expect, test } from "bun:test";
import type { HomeApi } from "../web/features/home/api";
import type { RoomEvent } from "../shared/room";
import { get } from "svelte/store";
import { createApplicationServices } from "../web/features/application/services";
import { createRoomLayout } from "../web/features/room-layout/controller";

const ME = "ana@example.com",
  ROOM = "aaaaaaaaaaaa";
const tick = () => new Promise((done) => setTimeout(done, 5));

function app(bar = false) {
  let href = "http://x/",
    entry: unknown = null,
    popped = (_drawn?: boolean) => {},
    event = (_event: RoomEvent) => {},
    time = 1_000;
  /** The slides whose page has not changed yet: the browser is taking its picture. */
  const slides: (() => void)[] = [];
  const homeApi = new Proxy({} as HomeApi, {
    get: (_api, name) => async () => {
      if (name !== "me") throw new Error("offline");
      return {
        email: ME,
        name: "Ana",
        books: [],
        waits: [],
        flags: bar ? { phone_bar: true } : {},
        v: "1",
      };
    },
  });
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
      socketUrl: (path) => path,
      visible: () => true,
      listenVisibility: () => () => {},
      seen: () => true,
      listenSeen: () => () => {},
      listenPop(callback) {
        popped = callback;
        return () => {};
      },
      enqueue: queueMicrotask,
      slide: (_motion, _ready, update) => void slides.push(update),
      navigateDocument() {},
      reload() {},
      logoutPost: async () => ({ ok: true }),
      logoutWarning() {},
      logoutFailure() {},
      shellVersion: null,
      storage: null,
      phone: () => true,
      clock: {
        now: () => time,
        schedule: () => 0,
        cancel() {},
      },
    },
    pwa: () =>
      ({
        account() {},
        beforeLogout: async () => {},
        dispose() {},
        alert() {},
      }) as never,
    homeApi,
    roomConnection: (options) => {
      event = options.onEvent as typeof event;
      return { start() {}, dispose() {}, send: () => true, resync() {} };
    },
    personalConnection: () =>
      ({ start() {}, dispose() {}, visibility() {}, online() {} }) as never,
  });
  /** The open room's page, as RoomScene gives it: its layout, with the bar's layers. */
  function page() {
    const scope = services.roomScope()!;
    const layout = createRoomLayout({
      scopeKey: "room",
      current: () => services.ownsRoom(scope),
      onDocumentClosed() {},
      phoneBar: () => get(services.phoneBar),
      leaving: () => get(services.phoneBar) && services.leavingPage(),
      browser: {
        href: () => href,
        state: () => entry,
        history: {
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
        storage: null,
        schedule: () => 0,
        cancel() {},
        enqueue: queueMicrotask,
      },
    });
    layout.startAsPhone();
    services.attachRoom(scope, {
      beforeNavigation: () => layout.beforeNavigation(),
      reset() {},
      consumePop: () => layout.consumePop(),
      deferNavigation: (callback) => layout.deferNavigation(callback),
      onTarget() {},
      onTransition() {},
      onTerminal() {},
    });
    return layout;
  }
  return {
    services,
    slides,
    page,
    wait: (ms: number) => void (time += ms),
    event: (value: unknown) => event(value as RoomEvent),
    /** Back to the home: the browser changes the address, then says so. */
    back() {
      href = "http://x/";
      entry = null;
      popped();
    },
    slide: () => slides.shift()?.(),
  };
}

const STATE = {
  t: "state",
  id: ROOM,
  me: ME,
  members: [ME],
  messages: [],
  epics: [],
  suggestions: [],
  online: [],
  book: { title: "Sala" },
};

test("an event of the room before the slide starts keeps the room on screen", async () => {
  const { services, slides, event, back, slide } = app();
  services.start();
  await tick();
  services.actions.navigate({ roomId: ROOM });
  slide();
  event(STATE);
  expect(services.roomScope()?.roomId).toBe(ROOM);

  back();
  expect(slides).toHaveLength(1);
  event({ t: "online", online: [ME] });
  expect(services.roomScope()?.roomId).toBe(ROOM);

  slide();
  expect(services.roomScope()).toBeNull();
  services.dispose();
});

for (const opens of ["map", "compose", "doc"] as const)
  test(`a tap while Back waits for its slide opens nothing (${opens}), and the page changes`, async () => {
    const { services, event, back, slide, page, wait } = app(true);
    services.start();
    await tick();
    services.actions.navigate({ roomId: ROOM });
    slide();
    event(STATE);
    const layout = page();
    const tap = () =>
      opens === "doc"
        ? layout.setPane("doc", { open: true })
        : layout.openLayer(opens);

    back();
    tap();
    expect(get(layout.layer)).toBeNull();
    expect(layout.read().sheet).toBeNull();
    slide();
    expect(get(services.state).route.kind).toBe("home");
    expect(services.roomScope()).toBeNull();

    // A slide that never comes does not hold the page for good.
    services.actions.navigate({ roomId: ROOM });
    expect(services.leavingPage()).toBe(true);
    wait(1_000);
    expect(services.leavingPage()).toBe(false);
    services.dispose();
  });

test("the page that slid out is let go", async () => {
  const { services, event, back, slide } = app(true);
  services.start();
  await tick();
  services.actions.navigate({ roomId: ROOM });
  slide();
  event(STATE);
  back();
  expect(services.leavingPage()).toBe(true);
  slide();
  expect(services.leavingPage()).toBe(false);
  services.dispose();
});
