// Review proof (stores, PR 1833). Passes on main 24d8433f0e, fails on refactor/svelte-doctor-stores 511ad3435a.
// The person socket says who is online before the first /api/me answer: the state module must keep it.
// Run it from the repository's scripts/ folder (the imports are relative to it).
import { expect, test } from "bun:test";
import { get } from "svelte/store";
import type { RoomEvent } from "../shared/room";
import type { MeResult } from "../shared/schemas";
import type { AccountApi } from "../web/features/account/api";
import { createApplicationInbox } from "../web/features/application/inbox";
import { createApplicationServices } from "../web/features/application/services";
import type { HomeApi } from "../web/features/home/api";
import type { createPersonalConnection } from "../web/features/home/connection";
import { createArchivedSession } from "../web/features/home/session";
import type { RoomCache } from "../web/features/room-cache/store";
import { optimisticWaits } from "../web/features/waits/optimistic";

/** The value now, as code outside components reads it. */
const now = <T>(source: Parameters<typeof get<T>>[0] | { peek(): T }) =>
  "peek" in source ? source.peek() : get(source);

const ANA = "ana@x.test",
  BIA = "bia@x.test",
  ROOM = "aaaaaaaaaaaa",
  OTHER = "bbbbbbbbbbbb";
const book = (id: string, title: string) => ({
  id,
  title,
  members: ANA,
  read_id: 0,
  last_human_id: 5,
  last_agent_id: 0,
  updated_at: 1,
});
const answer = (email: string, more: Record<string, unknown> = {}) =>
  ({
    email,
    name: email === ANA ? "Ana" : "Bia",
    books: [book(ROOM, "Produto"), book(OTHER, "Vendas")],
    folders: [],
    waits: [{ book_id: ROOM, thread: "t1", ref: "m7", text: "?", ts: 1 }],
    counts: { [ROOM]: { t1: 1 } },
    flags: {},
    friends: [],
    v: "1",
    ...more,
  }) as unknown as MeResult;
const turn = () => new Promise((done) => setTimeout(done, 5));

function app() {
  let href = "http://x/",
    entry: unknown = null,
    room = (_event: RoomEvent) => {},
    failing = false,
    pushAccount = "";
  const log: string[] = [];
  const reads: ((me: MeResult) => void)[] = [];
  let socket: Parameters<typeof createPersonalConnection>[0] | null = null;
  const who = () => services?.personal.peek()?.email.split("@")[0] ?? "nobody";
  const homeApi = new Proxy({} as HomeApi, {
    get: (_api, name) => (first: unknown) => {
      if (name === "me")
        return new Promise((resolve, reject) => {
          if (failing) return reject(new Error("offline"));
          reads.push(resolve as (me: MeResult) => void);
        });
      log.push(`read ${String(name)} as ${who()}`);
      if (name === "inboxThreads")
        return Promise.resolve({ threads: [], next: null });
      if (name === "archived")
        return Promise.resolve({ books: [], org: [], rooms: [], domain: null });
      void first;
      return Promise.reject(new Error("offline"));
    },
  });
  const accountApi = new Proxy({} as AccountApi, {
    get: (_api, name) => () => {
      log.push(`read ${String(name)} as ${who()}`);
      if (name === "orgRooms")
        return Promise.resolve({ rooms: [], orgs: [], orgs_state: "none" });
      if (name === "meApp")
        return Promise.resolve({ app: false, desktop: false });
      return Promise.reject(new Error("offline"));
    },
  });
  let services!: ReturnType<typeof createApplicationServices>;
  services = createApplicationServices({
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
      listenPop: () => () => {},
      enqueue: queueMicrotask,
      navigateDocument: (url) => log.push(`document ${url}`),
      reload() {},
      logoutPost: async () => ({ ok: true }),
      logoutWarning() {},
      logoutFailure() {},
      shellVersion: null,
      storage: null,
      phone: () => false,
      clock: { now: () => Date.now(), schedule: () => 0, cancel() {} } as never,
    },
    pwa: () =>
      ({
        // The same account again does nothing (pwa/service.ts): how many times it is told is not a fact.
        account: (email: string) => {
          if (email !== pushAccount) log.push(`pwa ${email}`);
          pushAccount = email;
        },
        beforeLogout: async () => ({ confirmed: true }),
        dispose() {},
        alert: () => log.push(`chime red ${red(OTHER, "t5")}`),
      }) as never,
    homeApi,
    accountApi,
    roomCache: {
      keep: (email: string, ids: string[]) =>
        log.push(`keep ${email} ${ids.length}`),
      clear: () => log.push("rooms cleared"),
      drop() {},
      load: async () => null,
      save() {},
    } as unknown as RoomCache,
    onIdentityReset: () => log.push(`drafts reset, me ${who()}`),
    roomConnection: (options) => {
      room = options.onEvent as typeof room;
      return { start() {}, dispose() {}, send: () => true, resync() {} };
    },
    personalConnection: (options) => {
      log.push(`socket for ${who()}`);
      socket = options;
      return {
        start() {},
        dispose: () => log.push("socket closed"),
        visibility() {},
        online() {},
      } as never;
    },
  });
  const red = (id: string, thread: string) =>
    services.personal.peek()?.counts?.[id]?.[thread] ?? 0;
  return {
    services,
    log,
    red,
    take: () => log.splice(0),
    room: (event: unknown) => room(event as RoomEvent),
    socket: () => socket!,
    offline: (value: boolean) => (failing = value),
    waiting: () => reads.length,
    async answer(me: MeResult) {
      for (const resolve of reads.splice(0)) resolve(me);
      await turn();
    },
  };
}
const state = (me: string) => ({
  t: "state",
  id: ROOM,
  me,
  members: [me],
  messages: [],
  epics: [],
  suggestions: [],
  online: [],
  book: { title: "Sala" },
});
const sorted = (lines: string[]) => [...lines].sort();
async function opened() {
  const one = app();
  one.services.start();
  await one.answer(answer(ANA));
  one.take();
  return one;
}

test("presence that comes before the first /api/me stays in the state module", async () => {
  const one = app();
  one.services.start();
  one.services.personal.presence({
    all: true,
    people: [{ email: BIA, online: true }],
  } as never);
  const facts = () =>
    now<{ online: Record<string, boolean> }>(
      one.services.stateModule.server as never,
    ).online;
  expect(facts()).toEqual({ [BIA]: true });
  await one.answer(answer(ANA));
  expect(
    now<{ online: Record<string, boolean> }>(
      one.services.personal.state as never,
    ).online,
  ).toEqual({ [BIA]: true });
  expect(facts()).toEqual({ [BIA]: true });
});
