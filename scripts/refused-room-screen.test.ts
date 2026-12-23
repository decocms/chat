// A room that refuses you on the data flow (room.get over POST /api/rpc) ends as "Você não tem acesso a esta sala.",
// as it does on the room socket. Only the room's own refusal ends it: everything else is asked again.
import { afterEach, expect, test } from "bun:test";
import type { HomeApi } from "../web/features/home/api";
import type { Room } from "../shared/room";
import { ContentErrorCode, type ContentRpcClient } from "../shared/contentRpc";
import type { RoomCache } from "../web/features/room-cache/store";
import { createApplicationServices } from "../web/features/application/services";

const ME = "ana@example.com",
  ROOM = "aaaaaaaaaaaa";
type Answer = { code: number; message: string } | "state";
const FORBIDDEN = {
  code: ContentErrorCode.FORBIDDEN,
  message: "not a member of this room",
};
const http = (message: string) => ({ code: -32603, message });
const realTimeout = globalThis.setTimeout;
afterEach(() => void (globalThis.setTimeout = realTimeout));
const settle = async () => {
  for (let n = 0; n < 6; n++) await new Promise((done) => setTimeout(done, 1));
};
const state = {
  t: "state",
  id: ROOM,
  me: ME,
  members: [ME],
  messages: [],
  epics: [],
  suggestions: [],
  online: [],
  book: { title: "Sala", owner: ME },
};

async function app(
  first: Answer,
  more: { books?: string[]; saved?: object; me?: false } = {},
) {
  let href = "http://x/",
    entry: unknown = null,
    answer = first,
    books = more.books ?? [],
    meFails = more.me === false;
  let timer = 0;
  const timers = new Map<number, () => void>();
  const put = (fn: () => void) => (timers.set(++timer, fn), timer);
  // The data flow asks again on the page's own timer: `later` runs it.
  globalThis.setTimeout = ((fn: () => void, ms = 0) =>
    ms < 200 ? realTimeout(fn, ms) : put(fn)) as typeof setTimeout;
  const asked: string[] = [],
    dropped: string[] = [];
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
      listenPop: () => () => {},
      enqueue: queueMicrotask,
      navigateDocument() {},
      reload() {},
      logoutPost: async () => ({ ok: true }),
      logoutWarning() {},
      logoutFailure() {},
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
        if (name !== "me" || meFails) throw new Error("offline");
        return {
          email: ME,
          name: "Ana",
          books: books.map((id) => ({ id, title: "Sala", members: ME, dm: 0 })),
          friends: [],
          waits: [],
          v: "1",
          flags: { dataflow: "wsme" },
        };
      },
    }),
    contentRpc: {
      async call(method: string) {
        if (method !== "room.get") return { ok: false, error: http("network") };
        asked.push(method);
        return answer === "state"
          ? { ok: true, result: state }
          : { ok: false, error: answer };
      },
      batch: async () => [],
    } as unknown as ContentRpcClient,
    roomCache: {
      load: async () => (more.saved ?? null) as Room | null,
      save() {},
      drop: (id: string) => void dropped.push(id),
      keep() {},
      clear() {},
    } as unknown as RoomCache,
    personalConnection: () =>
      ({ start() {}, dispose() {}, visibility() {}, online() {} }) as never,
  });
  services.start();
  await settle();
  const later = async () => {
    const due = [...timers.values()];
    timers.clear();
    for (const fn of due) fn();
    await settle();
  };
  return {
    services,
    asked,
    dropped,
    later,
    open: async () => {
      services.actions.navigate({ roomId: ROOM, thread: "main" });
      await settle();
      await later();
    },
    says: (next: Answer) => (answer = next),
    lists: (next: string[]) => (books = next),
    phase: () => services.rootRoom.read().phase,
    end: () => services.dispose(),
  };
}

test("a room that refuses you ends as not available, and is not asked again", async () => {
  for (const code of [ContentErrorCode.FORBIDDEN, ContentErrorCode.NOT_FOUND]) {
    const a = await app({ code, message: "x" });
    await a.open();
    expect(a.phase()).toBe("unavailable");
    const asked = a.asked.length;
    await a.later();
    expect(a.asked).toHaveLength(asked);
    a.end();
  }
});

test("Tentar de novo asks again, and the room opens when it lets you in", async () => {
  const a = await app(FORBIDDEN);
  await a.open();
  a.says("state");
  a.services.actions.retryRoom();
  await a.later();
  expect(a.phase()).toBe("live");
  a.end();
});

test("no network, a timeout, a busy or signed out server, or the whole API closed: still loading, asked again", async () => {
  for (const error of [
    http("network"),
    http("no answer"),
    http("bad result"),
    http("http 401"),
    // The API answers these before any room is looked at (src/api.ts, src/index.ts).
    http("http 403"),
    http("http 404"),
    http("http 429"),
    http("http 500"),
    { code: -32000, message: "too many calls this minute" },
  ]) {
    const a = await app(error);
    await a.open();
    expect(a.phase()).toBe("loading");
    const asked = a.asked.length;
    await a.later();
    expect(a.asked.length).toBeGreaterThan(asked);
    a.says("state");
    await a.later();
    expect(a.phase()).toBe("live");
    a.end();
  }
});

test("a room that your account lists is never refused on one answer: the account is read again first", async () => {
  const a = await app(FORBIDDEN, { books: [ROOM] });
  await a.open();
  expect(a.phase()).toBe("loading");
  // Still a member: it opens when the server says so.
  await a.later();
  expect(a.phase()).toBe("loading");
  a.says("state");
  await a.later();
  expect(a.phase()).toBe("live");
  a.end();
});

test("your account listed it, and does not any more: it ends", async () => {
  const a = await app(FORBIDDEN, { books: [ROOM] });
  a.lists([]);
  await a.open();
  await a.later();
  expect(a.phase()).toBe("unavailable");
  a.end();
});

test("an account that is not known yet decides nothing", async () => {
  const a = await app(FORBIDDEN, { me: false });
  await a.open();
  expect(a.phase()).toBe("loading");
  a.end();
});

test("a room that was on screen says that you were removed, and its saved copy goes", async () => {
  const a = await app("state");
  await a.open();
  expect(a.phase()).toBe("live");
  a.says(FORBIDDEN);
  a.services.rootRoom.resync();
  await a.later();
  expect(a.phase()).toBe("removed");
  expect(a.dropped).toContain(ROOM);
  a.end();
});

test("a saved copy of a room that you left goes too", async () => {
  const a = await app(FORBIDDEN, {
    saved: {
      ...state,
      typing: {},
      rev: 3,
      at: 5,
      messages: [{ id: 1, thread: "main", author: ME, ts: 1, text: "a" }],
    },
  });
  await a.open();
  expect(a.phase()).toBe("removed");
  expect(a.dropped).toContain(ROOM);
  a.end();
});
