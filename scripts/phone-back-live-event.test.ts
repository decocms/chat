// A phone's Back with the flag `native_back`: the address is the list's before the slide starts. An event of the room
// in that moment must leave the room on screen, because the browser's picture of the page is still to come.
import { expect, test } from "bun:test";
import type { HomeApi } from "../web/features/home/api";
import type { RoomEvent } from "../shared/room";
import { createApplicationServices } from "../web/features/application/services";

const ME = "ana@example.com",
  ROOM = "aaaaaaaaaaaa";
const tick = () => new Promise((done) => setTimeout(done, 5));

function app() {
  let href = "http://x/",
    entry: unknown = null,
    popped = (_drawn?: boolean) => {},
    event = (_event: RoomEvent) => {};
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
        v: "1",
        flags: { native_back: true },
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
        now: () => Date.now(),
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
  return {
    services,
    slides,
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

test("an event of the room before the slide starts keeps the room on screen", async () => {
  const { services, slides, event, back, slide } = app();
  services.start();
  await tick();
  services.actions.navigate({ roomId: ROOM });
  slide();
  event({
    t: "state",
    id: ROOM,
    me: ME,
    members: [ME],
    messages: [],
    epics: [],
    suggestions: [],
    online: [],
    book: { title: "Sala" },
  });
  expect(services.roomScope()?.roomId).toBe(ROOM);

  back();
  expect(slides).toHaveLength(1);
  event({ t: "online", online: [ME] });
  expect(services.roomScope()?.roomId).toBe(ROOM);

  slide();
  expect(services.roomScope()).toBeNull();
  services.dispose();
});
