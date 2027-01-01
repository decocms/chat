// The owners that follow the signed-in account (web/features/application/services.ts and the sessions it makes), as one
// app: what each does when /api/me answers, when an alert comes, when another account signs in and at sign-out, and
// what it can read at that moment. Written against the Svelte stores that this code had, and kept as it was when it
// moved to cells and events: only `now` below changed.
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

test("the first answer: the saved rooms are pruned, the socket opens, and what belongs to the account is read once", async () => {
  const { services, answer: answered, take } = app();
  services.start();
  expect(take()).toEqual([]);
  await answered(answer(ANA));
  expect(sorted(take())).toEqual([
    `keep ${ANA} 2`,
    `pwa ${ANA}`,
    "read meApp as ana",
    "read orgRooms as ana",
    "socket for ana",
  ]);
  services.dispose();
});

test("a second answer with the same rooms does none of it again; one more room prunes and reads the company's", async () => {
  const { services, answer: answered, take } = await opened();
  void services.personal.refresh();
  await answered(answer(ANA));
  expect(take()).toEqual([]);
  void services.personal.refresh();
  await answered(answer(ANA, { books: [book(ROOM, "Produto")] }));
  expect(sorted(take())).toEqual([`keep ${ANA} 1`, "read orgRooms as ana"]);
  services.dispose();
});

test("an alert from the person socket: the chime plays after the number is drawn", async () => {
  const { services, socket, take, red } = await opened();
  socket().onAlert!(OTHER, "t5");
  expect(take()).toEqual(["chime red 1"]);
  expect(red(OTHER, "t5")).toBe(1);
  services.dispose();
});

test("another account in the open room: each owner lets go of the first one before the second one is read", async () => {
  const one = await opened();
  const { services, take } = one;
  services.actions.navigate({ roomId: ROOM });
  await turn();
  one.room(state(ANA));
  expect(services.roomScope()?.account).toBe(ANA);
  const inbox = createApplicationInbox(services as never);
  inbox.open();
  const archived = createArchivedSession(services.personal);
  const { creator, search } = services.navigation;
  creator.open();
  services.personal.editCreate("Sala nova");
  search.open();
  services.account.open();
  optimisticWaits.hide((wait) => wait.ref === "m7");
  await turn();
  take();

  one.room(state(BIA));
  // In the same call: nothing of the first account is on screen or can be written.
  expect(services.personal.peek()).toBeNull();
  expect(services.roomScope()).toBeNull();
  expect(now(inbox.state).binding).toBeNull();
  expect(now(creator.state).open).toBe(false);
  expect(now(search.state).open).toBe(false);
  expect(now(services.account.state)).toMatchObject({ open: false, me: null });
  expect(now(services.personal.draft).create).toBe("");
  expect(now(services.stateModule.server).me).toBeNull();
  const lines = take();
  expect(lines).toContain("socket closed");
  expect(lines).toContain("rooms cleared");
  expect(lines.filter((line) => line.startsWith("drafts"))).toEqual([
    "drafts reset, me nobody",
  ]);
  expect(lines.filter((line) => line.startsWith("read"))).toEqual([]);
  // The old account's archived page does not read as the new one.
  void archived.load();
  expect(take().filter((line) => line.startsWith("read"))).toEqual([]);

  await one.answer(answer(BIA));
  const after = take();
  expect(after).toContain("socket for bia");
  expect(after).toContain(`keep ${BIA} 2`);
  expect(after.filter((line) => line.endsWith("as ana"))).toEqual([]);
  expect(services.personal.peek()?.waits.map((wait) => wait.ref)).toEqual([
    "m7",
  ]);
  inbox.dispose();
  archived.dispose();
  services.dispose();
});

test("the Inbox reads again when what waits changed, not when it is the same, and closes with its account", async () => {
  const one = await opened();
  const inbox = createApplicationInbox(one.services as never);
  inbox.open();
  await turn();
  expect(one.take()).toEqual(["read inboxThreads as ana"]);
  void one.services.personal.refresh();
  await one.answer(answer(ANA));
  expect(one.take().filter((line) => line.startsWith("read"))).toEqual([]);
  void one.services.personal.refresh();
  await one.answer(answer(ANA, { waits: [] }));
  expect(one.take().filter((line) => line.startsWith("read"))).toEqual([
    "read inboxThreads as ana",
  ]);
  one.services.personal.acceptIdentity(BIA);
  expect(now(inbox.state).binding).toBeNull();
  inbox.dispose();
  one.services.dispose();
});

test("offline: the account stays drawn, and a change in it is drawn too", async () => {
  const one = await opened();
  one.offline(true);
  void one.services.personal.refresh();
  await turn();
  expect(now(one.services.personal.state).error).not.toBe("");
  expect(one.services.personal.peek()?.email).toBe(ANA);
  const sent = optimisticWaits.hide((wait) => wait.ref === "m7");
  expect(one.services.personal.peek()?.waits).toEqual([]);
  sent.settle("refused");
  expect(one.services.personal.peek()?.waits).toHaveLength(1);
  one.services.dispose();
});

test("the session ends: the private data is gone before the page leaves, and the page leaves once", async () => {
  const one = await opened();
  one.services.actions.sessionLost();
  expect(one.services.personal.peek()).toBeNull();
  const lines = one.take();
  expect(lines).toContain("socket closed");
  expect(lines).toContain("drafts reset, me nobody");
  expect(lines.at(-1)).toBe("document /login?next=%2F");
  one.services.actions.sessionLost();
  expect(one.take()).toEqual([]);
  one.services.dispose();
});

test("disposed: an answer that comes later runs nothing", async () => {
  const one = await opened();
  void one.services.personal.refresh();
  one.services.dispose();
  one.take();
  await one.answer(answer(ANA, { books: [] }));
  expect(one.take()).toEqual([]);
});
