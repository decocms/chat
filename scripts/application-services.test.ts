import { expect, test } from "bun:test";
import { get } from "svelte/store";
import type { Room, RoomEvent } from "../shared/room";
import type { CommandOutcome } from "../shared/commands";
import type { RootConnection } from "../web/features/root-room/session";
import type { RoomConnectionOptions } from "../web/app/roomConnection";
import type { AgentsApi } from "../web/features/agents/api";
import { createApplicationServices } from "../web/features/application/services";
import { HomeFailure } from "../web/features/home/api";
import {
  applicationRoute,
  createApplicationRouter,
  roomTransition,
} from "../web/features/app-navigation/router";
import { createDocumentDrafts } from "../web/features/documents/session";
import { targetHref } from "../web/features/home/model";
import type {
  ApplicationRoomAdapter,
  ApplicationRoomIntent,
} from "../web/features/application/types";
import { homeApi, me, manualClock, settle, deferred } from "./home-fixtures";
import {
  createRoomVisits,
  RESUME_THREAD_MS,
} from "../web/features/navigation/recent";
import type { RoomCache } from "../web/features/room-cache/store";

function canonical(id = "aaaaaa", account = "me@test.com"): Room {
  return {
    id,
    me: account,
    book: { title: id, owner: account },
    members: [account],
    messages: [],
    epics: [],
    typing: {},
    online: [],
    suggestions: [],
  };
}
function event(room: Room): RoomEvent {
  const { id: _id, typing: _typing, ...state } = room;
  return { t: "state", ...state };
}
function fixture(
  initial = "http://vb.test/",
  shellVersion: string | null = "development",
  /** When given, the browser has view transitions: their updates land here. */
  transitions?: (() => Promise<void> | void)[],
  roomCache?: RoomCache,
) {
  const timer = manualClock();
  let href = initial,
    currentMe = me(),
    pop = () => {},
    visible = () => {},
    now = 0,
    meFailure: Error | null = null;
  let onDocumentNavigation = () => {};
  let duringIdentityReset = () => {};
  let popStops = 0,
    visibleStops = 0,
    identityResets = 0,
    pwaDisposals = 0,
    posts = 0;
  const queued: (() => void)[] = [],
    accounts: string[] = [],
    history: string[] = [],
    documentNavigations: string[] = [];
  const connections: {
    callbacks: RoomConnectionOptions;
    connection: RootConnection;
    disposed: number;
    commands: unknown[];
  }[] = [];
  const channels: {
    options: Parameters<
      typeof import("../web/features/home/connection").createPersonalConnection
    >[0];
    disposed: number;
  }[] = [];
  const cleanup = deferred<{
    local: boolean;
    settled: boolean;
    confirmed: boolean;
  }>();
  const agentsApi: AgentsApi = {
    identity: async () => currentMe.email,
    grants: async () => ({ agents: [], last_used: null }),
    revoke: async () => ({ ok: true, removed: 0 }),
    room: async () => ({ claude_on: false, agents: [], sandboxes: [] }),
    focus: async () => ({ ok: true }),
    toggle: async (_id, on) => ({ ok: true, claude_on: on }),
    delivery: async () => ({ ok: true }),
    sandboxes: async () => ({ connected: true, claude: true, sandboxes: [] }),
    create: async () => ({ ok: true, id: "new", vm_id: "vm", name: "new" }),
    power: async () => ({ ok: true }),
    setup: async () => ({ ok: true, log: "" }),
    remove: async () => ({ ok: true }),
    terminal: async () => ({
      url: "wss://api.freestyle.sh/v5/vms/vm/pty",
      token: "fixture",
    }),
    connected: async () => ({ connected: true }),
    saveKey: async () => ({ ok: true }),
    removeKey: async () => ({ ok: true }),
    saveToken: async () => ({ ok: true }),
    removeToken: async () => ({ ok: true }),
    removeStudio: async () => ({ ok: true }),
    studioProjects: async () => ({ projects: [] }),
    addAgent: async () => ({ ok: true as const }),
    renameAgent: async () => ({ ok: true as const }),
    removeAgent: async () => ({ ok: true as const }),
  };
  const visits = createRoomVisits(null);
  const services = createApplicationServices({
    visits,
    ...(roomCache ? { roomCache } : {}),
    browser: {
      origin: "http://vb.test",
      href: () => href,
      history: {
        pushState(_data, _unused, url) {
          href = new URL(String(url), href).href;
          history.push(href);
        },
        replaceState(_data, _unused, url) {
          href = new URL(String(url), href).href;
        },
      },
      socketUrl: (path) => `ws://vb.test${path}`,
      visible: () => true,
      listenVisibility(callback) {
        visible = callback;
        return () => {
          visibleStops++;
        };
      },
      listenPop(callback) {
        pop = callback;
        return () => {
          popStops++;
        };
      },
      enqueue: (callback) => queued.push(callback),
      ...(transitions
        ? { viewTransition: (update) => void transitions.push(update) }
        : {}),
      navigateDocument: (url) => {
        documentNavigations.push(url);
        onDocumentNavigation();
      },
      reload: () => documentNavigations.push("reload"),
      logoutPost: async () => {
        posts++;
        return { ok: true };
      },
      logoutWarning: () => {},
      logoutFailure: () => {},
      shellVersion,
      clock: { ...timer.clock, now: () => now },
    },
    pwa: () => ({
      account: (value) => {
        accounts.push(value);
      },
      alert: () => {},
      beforeLogout: () => cleanup.promise,
      dispose: () => {
        pwaDisposals++;
      },
    }),
    homeApi: homeApi({
      me: async () => {
        if (meFailure) throw meFailure;
        return currentMe;
      },
    }),
    agentsApi,
    runnerFetch: async (input, init) => {
      expect(String(input).startsWith("http://127.0.0.1:47321/")).toBe(true);
      expect(init?.credentials).toBe("omit");
      return new Response("null", {
        headers: { "content-type": "application/json" },
      });
    },
    accountApi: {
      logins: async () => ({
        logins: [],
      }),
      name: async (name) => ({ ok: true, name }),
      avatar: async () => ({ ok: true, avatar: 1 }),
      connect: async () => ({ ok: true as const }),
      dismiss: async () => ({ ok: true as const }),
      answerInvite: async () => ({ ok: true as const }),
      orgRooms: async () => ({ domain: null, rooms: [] }),
      seeOrgRooms: async () => ({ ok: true as const }),
      meApp: async () => ({ app: true }),
      joinOrg: async () => ({ ok: true as const, member: true as const }),
    },
    onIdentityReset: () => {
      identityResets++;
      duringIdentityReset();
    },
    roomConnection(callbacks) {
      const entry: {
        callbacks: RoomConnectionOptions;
        disposed: number;
        commands: unknown[];
      } = { callbacks, disposed: 0, commands: [] };
      const connection: RootConnection = {
        start() {},
        dispose() {
          entry.disposed++;
        },
        resync() {},
        send(command) {
          entry.commands.push(command);
          return true;
        },
        request(command): Promise<CommandOutcome> {
          entry.commands.push(command);
          return Promise.resolve({ ok: true });
        },
      };
      connections.push({
        ...entry,
        connection,
        get disposed() {
          return entry.disposed;
        },
      });
      return connection;
    },
    personalConnection(options) {
      const entry = { options, disposed: 0 };
      channels.push(entry);
      return {
        start() {},
        restart() {},
        dispose() {
          entry.disposed++;
        },
      };
    },
  });
  return {
    services,
    visits,
    connections,
    channels,
    history,
    documentNavigations,
    queued,
    accounts,
    cleanup,
    identityResets: () => identityResets,
    posts: () => posts,
    disposals: () => pwaDisposals,
    stops: () => ({ pop: popStops, visibility: visibleStops }),
    canonical(next: ReturnType<typeof me>) {
      currentMe = next;
    },
    failMe(error: Error) {
      meFailure = error;
    },
    beforeDocumentNavigation(callback: () => void) {
      onDocumentNavigation = callback;
    },
    duringIdentityReset(callback: () => void) {
      duringIdentityReset = callback;
    },
    pop(url: string) {
      href = url;
      pop();
    },
    visible: () => visible(),
    advance(ms: number) {
      now += ms;
      timer.advance(ms);
    },
    flushQueued() {
      for (const callback of queued.splice(0)) callback();
    },
  };
}
function adapter() {
  const targets: ApplicationRoomIntent[] = [],
    resets: string[] = [];
  let before = 0;
  const owner: ApplicationRoomAdapter = {
    beforeNavigation() {
      before++;
    },
    reset: (reason) => resets.push(reason),
    consumePop: () => false,
    deferNavigation: () => false,
    onTarget: (intent) => targets.push(intent),
    onTransition() {},
    onTerminal() {},
  };
  return { owner, targets, resets, before: () => before };
}

test("transient suggestion navigation keeps main URL and one live connection, including deferred sheet-entry reuse", async () => {
  const h = fixture("http://vb.test/b/aaaaaa");
  h.services.start();
  await settle();
  const room = canonical();
  room.suggestions = [{ title: "Preview", tasks: [] }];
  h.connections[0]!.callbacks.onEvent(event(room));
  const shell = adapter();
  let queued: (() => void) | undefined,
    holding = true;
  shell.owner.deferNavigation = (callback) => {
    if (!holding) return false;
    queued = callback;
    return true;
  };
  h.services.attachRoom(h.services.roomScope()!, shell.owner);
  shell.targets.length = 0;
  h.services.actions.selectThread("pre:0", { replace: true });
  expect(shell.targets).toHaveLength(0);
  expect(h.services.rootRoom.read().thread).toBe("main");
  holding = false;
  queued?.();
  expect(shell.targets.map((intent) => intent.target.thread)).toEqual([
    "pre:0",
  ]);
  expect(h.services.rootRoom.read().thread).toBe("pre:0");
  expect(h.connections).toHaveLength(1);
  expect(h.history).toHaveLength(0); // Reuses the existing mobile sheet entry.
  expect(get(h.services.state).href).not.toContain("pre:");
  expect(applicationRoute(get(h.services.state).href)).toMatchObject({
    kind: "room",
    target: { thread: "main" },
  });
  h.services.actions.selectThread("main");
  expect(h.history).toHaveLength(1); // Subsequent ordinary selection pushes.
  h.services.actions.selectThread("pre:1");
  expect(h.history).toHaveLength(1); // Unknown preview cannot change history or presentation.
  h.services.dispose();
});

test("deferred transient route retains its target once, but cannot run after router disposal", () => {
  let href = "http://vb.test/b/aaaaaa",
    holding = true;
  let queued: (() => void) | undefined;
  const targets: string[] = [],
    writes: string[] = [];
  const router = createApplicationRouter({
    current: () => href,
    history: {
      pushState(_state, _unused, url) {
        href = new URL(String(url), href).href;
        writes.push("push");
      },
      replaceState(_state, _unused, url) {
        href = new URL(String(url), href).href;
        writes.push("replace");
      },
    },
    activate: () => {
      throw Error("same room must retain its connection");
    },
    beforeChange() {},
    sameRoom: (target) => {
      targets.push(target.thread ?? "main");
      return true;
    },
    consumePop: () => false,
    document() {},
    deferNavigation: (callback) => {
      if (!holding) return false;
      queued = callback;
      return true;
    },
  });
  router.go({ roomId: "aaaaaa", thread: "main" }, true, "pre:0");
  expect(targets).toEqual([]);
  holding = false;
  queued?.();
  expect(targets).toEqual(["pre:0"]);
  expect(writes).toEqual(["replace"]);
  expect(applicationRoute(href)).toMatchObject({
    kind: "room",
    target: { thread: "main" },
  });
  holding = true;
  router.go({ roomId: "aaaaaa", thread: "main" }, false, "pre:0");
  router.dispose();
  holding = false;
  queued?.();
  expect(targets).toEqual(["pre:0"]);
  expect(writes).toEqual(["replace"]);
});

test("application starts one account/channel and disposes every document listener once", async () => {
  const h = fixture();
  expect(h.services.active()).toBe(false);
  expect(Object.keys(h.services.rootRoom.cache)).toEqual(["delete"]);
  if (false) {
    // @ts-expect-error RoomShell may evict, never inspect or reinsert private snapshots.
    h.services.rootRoom.cache.set("aaaaaa", canonical());
    // @ts-expect-error Account/cache reset remains the application owner's lifecycle.
    h.services.rootRoom.cache.clear();
  }
  expect(h.channels).toHaveLength(0);
  h.services.start();
  h.services.start();
  await settle();
  expect(h.services.active()).toBe(true);
  expect(h.channels).toHaveLength(1);
  expect(h.services.pwa).toBe(h.services.pwa);
  expect(get(h.services.state).availableVersion).toBeNull();
  h.services.dispose();
  h.services.dispose();
  expect(h.services.active()).toBe(false);
  h.channels[0]!.options.onConnected?.();
  h.visible();
  h.pop("http://vb.test/b/aaaaaa");
  expect(h.connections).toHaveLength(0);
  expect(h.channels[0]!.disposed).toBe(1);
  expect(h.disposals()).toBe(1);
  expect(h.stops()).toEqual({ pop: 1, visibility: 1 });
});

test("initial deep file intent waits for canonical room and late RoomShell attachment, then replays once", async () => {
  const h = fixture("http://vb.test/b/aaaaaa#fabcdef");
  h.services.start();
  await settle();
  expect(h.services.roomScope()).toBeNull();
  h.connections[0]!.callbacks.onEvent(event(canonical()));
  const shell = adapter(),
    scope = h.services.roomScope()!;
  const detach = h.services.attachRoom(scope, shell.owner);
  expect(shell.targets).toHaveLength(1);
  expect(shell.targets[0]!.target.fileId).toBe("abcdef");
  expect(shell.targets[0]!.scope.connection).toBe(h.connections[0]!.connection);
  h.connections[0]!.callbacks.onEvent(event(canonical()));
  expect(shell.targets).toHaveLength(1);
  detach();
  h.services.attachRoom(scope, adapter().owner);
  expect(shell.targets).toHaveLength(1);
  h.services.dispose();
});

test("same-room target preserves history/router and validates selected thread before message/file intent", async () => {
  const h = fixture("http://vb.test/b/aaaaaa");
  h.services.start();
  await settle();
  h.connections[0]!.callbacks.onEvent(event(canonical()));
  const shell = adapter();
  h.services.attachRoom(h.services.roomScope()!, shell.owner);
  h.services.actions.navigate({
    roomId: "aaaaaa",
    thread: "missing",
    messageId: 12,
  });
  expect(h.connections).toHaveLength(1);
  expect(shell.targets.at(-1)?.target).toMatchObject({
    roomId: "aaaaaa",
    thread: "main",
    messageId: 12,
  });
  expect(shell.before()).toBe(1);
  expect(h.history).toHaveLength(1);
  h.services.actions.selectPane("files");
  expect(shell.targets.at(-1)?.pane).toBe("files");
  h.services.dispose();
});

test("departed shell cleanup cannot detach replacement, and queued old deep link cannot cross navigation", async () => {
  const h = fixture("http://vb.test/b/aaaaaa#fabcdef");
  h.services.start();
  await settle();
  h.connections[0]!.callbacks.onEvent(event(canonical()));
  const first = adapter(),
    second = adapter();
  const detachOld = h.services.attachRoom(h.services.roomScope()!, first.owner);
  h.services.attachRoom(h.services.roomScope()!, second.owner);
  detachOld();
  h.services.actions.selectPane("doc");
  expect(second.targets.at(-1)?.pane).toBe("doc");
  h.services.actions.navigate({ roomId: "bbbbbb", fileId: "ffff" });
  h.connections[0]!.callbacks.onEvent(event(canonical()));
  expect(h.services.rootRoom.read().roomId).toBe("bbbbbb");
  h.connections[1]!.callbacks.onEvent(event(canonical("bbbbbb")));
  const next = adapter();
  h.services.attachRoom(h.services.roomScope()!, next.owner);
  expect(next.targets.map((value) => value.target.fileId)).toEqual(["ffff"]);
  h.services.dispose();
});

test("same services-owned Apps authority evicts immediately and vetoes recache before public reentrant navigation", async () => {
  const h = fixture("http://vb.test/b/aaaaaa");
  h.services.start();
  await settle();
  h.connections[0]!.callbacks.onEvent(event(canonical()));
  const authority = h.services.appsAuthority()!;
  expect(h.services.appsAuthority()).toBe(authority);
  authority.deny();
  let reentered = false;
  const stop = h.services.rootRoom.state.subscribe((snapshot) => {
    if (reentered || snapshot.snapshotGeneration !== 2) return;
    reentered = true;
    h.services.actions.home();
    h.services.actions.navigate({ roomId: "aaaaaa" });
    expect(h.services.rootRoom.read().room).toBeNull();
  });
  h.connections[0]!.callbacks.onEvent(event(canonical()));
  expect(reentered).toBe(true);
  stop();
  h.services.dispose();
});

test("identity replacement resets private services synchronously and old room/channel results cannot repopulate", async () => {
  const h = fixture("http://vb.test/b/aaaaaa");
  h.services.start();
  await settle();
  h.connections[0]!.callbacks.onEvent(event(canonical()));
  const shell = adapter();
  h.services.attachRoom(h.services.roomScope()!, shell.owner);
  const prior = h.channels[0]!;
  h.canonical(me({ email: "b@test", name: "B", books: [] }));
  await h.services.personal.refresh();
  await settle();
  expect(h.identityResets()).toBe(1);
  expect(h.services.rootRoom.read().room).toBeNull();
  expect(shell.resets).toContain("identity");
  expect(prior.disposed).toBe(1);
  h.connections[0]!.callbacks.onEvent(event(canonical()));
  prior.options.onAgents("*");
  expect(h.services.rootRoom.read().room).toBeNull();
  h.services.actions.home();
  h.flushQueued();
  expect(get(h.services.state).route.kind).toBe("home");
  h.services.dispose();
});

test("application logout uses one existing PWA cleanup queue and fences an observed identity replacement", async () => {
  const h = fixture();
  h.services.start();
  await settle();
  const leaving = h.services.actions.logout(false);
  h.canonical(me({ email: "b@test" }));
  await h.services.personal.refresh();
  await settle();
  h.cleanup.resolve({ local: true, settled: true, confirmed: true });
  await leaving;
  expect(h.posts()).toBe(0);
  expect(h.documentNavigations).toEqual(["reload"]);
  h.services.dispose();
});

test("a signed-out browser keeps no drafts and no unsent messages (composer draftStore and outbox)", async () => {
  const map = new Map<string, string>();
  const storage = {
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
  } as Storage;
  const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    value: storage,
    configurable: true,
    writable: true,
  });
  try {
    map.set('vb:outbox:["a@test","r","main"]', "[]");
    map.set("vb:draft:x", "{}");
    map.set("other", "kept");
    const h = fixture();
    h.services.start();
    await settle();
    const leaving = h.services.actions.logout(false);
    await settle();
    h.cleanup.resolve({ local: true, settled: true, confirmed: true });
    await leaving;
    await settle();
    expect(h.documentNavigations.at(-1)).toContain("/login?out=1");
    expect([...map.keys()]).toEqual(["other"]);
    h.services.dispose();
  } finally {
    if (before) Object.defineProperty(globalThis, "localStorage", before);
    else delete (globalThis as { localStorage?: Storage }).localStorage;
  }
});

test("identity teardown flushes the old room before clearing application-owned draft banks", async () => {
  const h = fixture("http://vb.test/b/aaaaaa");
  h.services.start();
  await settle();
  h.connections[0]!.callbacks.onEvent(event(canonical()));
  const documents = createDocumentDrafts();
  const target = { account: "me@test.com", roomId: "aaaaaa", epicId: null };
  const order: string[] = [];
  const shell = adapter();
  shell.owner.reset = (reason) => {
    if (reason !== "identity") return;
    order.push("room");
    documents.set(target, { text: "Private old-account recovery", scroll: 0 });
  };
  h.services.attachRoom(h.services.roomScope()!, shell.owner);
  h.duringIdentityReset(() => {
    order.push("bank");
    documents.clear();
  });
  h.canonical(me({ email: "b@test", name: "B", books: [] }));
  await h.services.personal.refresh();
  await settle();
  expect(order).toEqual(["room", "bank"]);
  expect(documents.get(target)).toBeUndefined();
  h.services.dispose();
});

test("navigation requested by the synchronous identity reset runs after private teardown and supersedes old URL recovery", async () => {
  const h = fixture("http://vb.test/b/aaaaaa#fabcdef");
  h.services.start();
  await settle();
  h.connections[0]!.callbacks.onEvent(event(canonical()));
  h.duringIdentityReset(() =>
    h.services.actions.navigate({ roomId: "bbbbbb", messageId: 9 }),
  );
  h.canonical(me({ email: "b@test" }));
  await h.services.personal.refresh();
  await settle();
  expect(h.services.rootRoom.read().roomId).toBe("bbbbbb");
  h.flushQueued();
  expect(h.services.rootRoom.read().roomId).toBe("bbbbbb");
  h.connections.at(-1)!.callbacks.onEvent(event(canonical("bbbbbb", "b@test")));
  const shell = adapter();
  h.services.attachRoom(h.services.roomScope()!, shell.owner);
  expect(shell.targets.map((value) => value.target.messageId)).toEqual([9]);
  h.services.dispose();
});

test("known Personal global 401 revokes private scope and caches before login redirect, never reviving from old callbacks", async () => {
  const h = fixture("http://vb.test/b/aaaaaa#fabcdef");
  h.services.start();
  await settle();
  h.connections[0]!.callbacks.onEvent(event(canonical()));
  const authority = h.services.appsAuthority()!;
  h.services.personal.editAsk("Private account draft");
  h.beforeDocumentNavigation(() => {
    expect(h.services.rootRoom.read().room).toBeNull();
    expect(h.services.personal.peek()).toBeNull();
    expect(get(h.services.personal.draft).ask).toBe("");
    expect(authority.current()).toBe(false);
    expect(get(h.services.state).sessionDenied).toBe(true);
  });
  h.failMe(new HomeFailure("not-authenticated", 401));
  await h.services.personal.refresh();
  await settle();
  expect(h.documentNavigations).toHaveLength(1);
  expect(h.documentNavigations[0]).toContain("/login?");
  h.connections[0]!.callbacks.onEvent(event(canonical()));
  h.channels[0]!.options.onAccount();
  h.flushQueued();
  h.services.actions.navigate({ roomId: "aaaaaa" });
  expect(h.services.rootRoom.read().room).toBeNull();
  expect(h.services.appsAuthority()).toBeNull();
  expect(h.connections).toHaveLength(1);
  expect(h.disposals()).toBe(1);
  h.services.dispose();
  expect(h.disposals()).toBe(1);
});

test("release availability compares the shell ETag, stays quiet on fresh load and recognizes a later release", async () => {
  const h = fixture("http://vb.test/", "current-html-etag");
  h.canonical(me({ v: "current-html-etag" }));
  h.services.start();
  await settle();
  expect(get(h.services.state).availableVersion).toBeNull();
  h.canonical(me({ v: "next-html-etag" }));
  await h.services.personal.refresh();
  await settle();
  expect(get(h.services.state).availableVersion).toBe("next-html-etag");
  h.services.dispose();
});

test("validated app catalog/tool and legacy epic/document hashes preserve explicit query precedence", () => {
  const root = "http://vb.test/b/aaaaaa",
    cid = "abcdef123456";
  expect(applicationRoute(root + "#app:" + cid)).toMatchObject({
    kind: "room",
    target: { thread: "main", app: { connection: cid } },
  });
  const target = {
    roomId: "aaaaaa",
    thread: "other",
    app: { connection: "room", tool: "report-v2" },
  };
  expect(
    applicationRoute(new URL(targetHref(target), root).href),
  ).toMatchObject({ kind: "room", target });
  expect(applicationRoute(root + "#eother")).toMatchObject({
    kind: "room",
    target: { thread: "other", document: false },
  });
  expect(applicationRoute(root + "#doc:other")).toMatchObject({
    kind: "room",
    target: { thread: "other", document: true },
  });
  expect(applicationRoute(root + "?t=main#doc:other")).toMatchObject({
    kind: "room",
    target: { thread: "main", document: true },
  });
  expect(applicationRoute(root + "?t=explicit#eother")).toMatchObject({
    kind: "room",
    target: { thread: "explicit" },
  });
  for (const hash of [
    "#app:foreign",
    "#app:" + cid + "/",
    "#app:" + cid + "/tool/extra",
    "#app:" + cid + "/%2e%2e",
    "#app:" + cid + "/<script>",
    "#doc:other:extra",
    "#document",
  ]) {
    const route = applicationRoute(root + hash);
    expect(route.kind).toBe("room");
    if (route.kind !== "room") throw Error("Expected room URL");
    expect(route.target.app).toBeUndefined();
    expect(route.target.document).toBe(false);
  }
});

test("initial OAuth catalog return is delivered once after canonical room validation and late attachment", async () => {
  const h = fixture("http://vb.test/b/aaaaaa#app:abcdef123456");
  h.services.start();
  await settle();
  h.connections[0]!.callbacks.onEvent(event(canonical()));
  const shell = adapter();
  h.services.attachRoom(h.services.roomScope()!, shell.owner);
  expect(shell.targets.map((intent) => intent.target.app)).toEqual([
    { connection: "abcdef123456" },
  ]);
  h.services.attachRoom(h.services.roomScope()!, adapter().owner);
  expect(shell.targets).toHaveLength(1);
  h.services.dispose();
});

test("app route ownership survives Viewer/Sheet deferral as an immutable target but cannot cross disposal", async () => {
  const h = fixture("http://vb.test/b/aaaaaa");
  h.services.start();
  await settle();
  h.connections[0]!.callbacks.onEvent(event(canonical()));
  const shell = adapter();
  h.services.attachRoom(h.services.roomScope()!, shell.owner);
  shell.targets.length = 0;
  let holding = true,
    queued: (() => void) | undefined;
  shell.owner.deferNavigation = (callback) => {
    if (!holding) return false;
    queued = callback;
    return true;
  };
  const app = { connection: "abcdef123456", tool: "original" };
  h.services.actions.navigate({ roomId: "aaaaaa", app });
  app.tool = "changed-after-gesture";
  expect(shell.targets).toHaveLength(0);
  holding = false;
  queued?.();
  expect(shell.targets.at(-1)?.target.app).toEqual({
    connection: "abcdef123456",
    tool: "original",
  });
  expect(h.connections).toHaveLength(1);
  holding = true;
  h.services.actions.navigate("/b/aaaaaa#app:abcdef123456");
  h.services.dispose();
  holding = false;
  queued?.();
  expect(shell.targets).toHaveLength(1);
});

test("deleted legacy document target is marked unavailable instead of opening it as main", async () => {
  const h = fixture("http://vb.test/b/aaaaaa#doc:deleted");
  h.services.start();
  await settle();
  h.connections[0]!.callbacks.onEvent(event(canonical()));
  const shell = adapter();
  h.services.attachRoom(h.services.roomScope()!, shell.owner);
  expect(shell.targets.at(-1)).toMatchObject({
    target: { thread: "main", document: true },
    unavailableThread: "deleted",
  });
  expect(h.services.rootRoom.read().thread).toBe("main");
  h.services.dispose();
});

test("authorized legacy epic hashes canonicalize in place before Viewer can own the hash", async () => {
  for (const hash of ["#eother", "#doc:other"]) {
    const h = fixture("http://vb.test/b/aaaaaa" + hash);
    h.services.start();
    await settle();
    const room = canonical();
    room.epics = [{ id: "other", title: "Other", tasks: [] }];
    h.connections[0]!.callbacks.onEvent(event(room));
    const shell = adapter();
    h.services.attachRoom(h.services.roomScope()!, shell.owner);
    const url = new URL(get(h.services.state).href);
    expect(url.searchParams.get("t")).toBe("other");
    expect(url.hash).toBe(hash.startsWith("#doc") ? "#doc" : "");
    expect(shell.targets.at(-1)?.target.thread).toBe("other");
    expect(h.connections).toHaveLength(1);
    expect(h.history).toHaveLength(0); // One initial entry, no navigation push.
    h.services.dispose();
  }
});

test("an initial app continuation cannot survive room departure or negative canonical membership", async () => {
  const h = fixture("http://vb.test/b/aaaaaa#app:abcdef123456");
  h.services.start();
  await settle();
  h.connections[0]!.callbacks.onEvent(event(canonical()));
  h.services.actions.navigate({ roomId: "bbbbbb" });
  h.connections[1]!.callbacks.onEvent(event(canonical("bbbbbb")));
  const next = adapter();
  h.services.attachRoom(h.services.roomScope()!, next.owner);
  expect(next.targets).toHaveLength(1);
  expect(next.targets[0]?.target.app).toBeUndefined();
  h.services.actions.navigate("/b/aaaaaa#app:abcdef123456");
  h.connections
    .at(-1)!
    .callbacks.onEvent(event({ ...canonical(), members: [] }));
  expect(h.services.roomScope()).toBeNull();
  expect(h.services.rootRoom.read().room).toBeNull();
  expect(h.services.rootRoom.read().phase).toBe("removed");
  h.services.dispose();
});

test("reentrant navigation during canonical legacy URL publication cancels the old target", async () => {
  const h = fixture("http://vb.test/b/aaaaaa#eother");
  h.services.start();
  await settle();
  const room = canonical();
  room.epics = [{ id: "other", title: "Other", tasks: [] }];
  h.connections[0]!.callbacks.onEvent(event(room));
  const shell = adapter();
  let replaced = false;
  const stop = h.services.state.subscribe((value) => {
    if (!replaced && new URL(value.href).searchParams.get("t") === "other") {
      replaced = true;
      h.services.actions.home();
    }
  });
  h.services.attachRoom(h.services.roomScope()!, shell.owner);
  expect(replaced).toBe(true);
  expect(h.services.rootRoom.read().room).toBeNull();
  expect(shell.targets).toHaveLength(0);
  expect(get(h.services.state).route.kind).toBe("home");
  stop();
  h.services.dispose();
});

test("switching rooms or DMs, or between the home and one, animates; a thread in the same room doesn't", () => {
  const dmA = `dm${"a".repeat(20)}`,
    dmB = `dm${"b".repeat(20)}`,
    at = (path: string) => applicationRoute(`http://vb.test${path}`);
  expect(roomTransition(at(`/b/${dmA}`), at(`/b/${dmB}`))).toBe(true);
  expect(roomTransition(at("/"), at(`/b/${dmA}`))).toBe(true);
  expect(roomTransition(at(`/b/${dmA}`), at("/"))).toBe(true);
  expect(roomTransition(at(`/b/${dmA}`), at("/b/cccccc"))).toBe(true);
  expect(roomTransition(at("/b/cccccc"), at("/b/dddddd"))).toBe(true);
  expect(roomTransition(at("/"), at("/b/cccccc"))).toBe(true);
  expect(roomTransition(at("/b/cccccc"), at("/"))).toBe(true);
  expect(roomTransition(at(`/b/${dmA}`), at(`/b/${dmA}?t=e1`))).toBe(false);
  expect(roomTransition(at("/b/cccccc"), at("/b/cccccc?t=e1"))).toBe(false);
  expect(roomTransition(at(`/b/${dmA}`), at("/archived"))).toBe(false);
  expect(roomTransition(at("/archived"), at("/b/cccccc"))).toBe(false);
});

test("a room switch starts its view transition before anything changes, holds it for the room's state, and only the latest runs", async () => {
  const updates: (() => Promise<void> | void)[] = [];
  const dmA = `dm${"a".repeat(20)}`,
    dmB = `dm${"b".repeat(20)}`;
  const h = fixture(`http://vb.test/b/${dmA}`, "development", updates);
  h.services.start();
  await settle();
  h.connections[0]!.callbacks.onEvent(event(canonical(dmA)));
  h.services.actions.navigate({ roomId: dmB });
  // The browser captures the old screen first: no URL or room change yet.
  expect(updates).toHaveLength(1);
  expect(h.history).toHaveLength(0);
  expect(h.services.rootRoom.read().roomId).toBe(dmA);
  let settled = false;
  const held = Promise.resolve(updates[0]!()).then(() => (settled = true));
  expect(h.history.at(-1)).toContain(`/b/${dmB}`);
  expect(h.services.rootRoom.read().roomId).toBe(dmB);
  await settle();
  expect(settled).toBe(false);
  h.connections[1]!.callbacks.onEvent(event(canonical(dmB)));
  await held;
  expect(settled).toBe(true);
  // Two quick switches: the first one's update finds a newer one and does nothing.
  h.services.actions.navigate({ roomId: dmA });
  h.services.actions.home();
  expect(updates).toHaveLength(3);
  await updates[1]!();
  expect(h.services.rootRoom.read().roomId).toBe(dmB);
  await updates[2]!();
  expect(get(h.services.state).route.kind).toBe("home");
  // Back to the DM through the browser's history animates too.
  h.pop(`http://vb.test/b/${dmB}`);
  expect(updates).toHaveLength(4);
  expect(get(h.services.state).route.kind).toBe("home");
  void updates[3]!();
  expect(h.services.rootRoom.read().roomId).toBe(dmB);
  // A room that isn't a DM switches the same way.
  h.services.actions.navigate({ roomId: "cccccc" });
  expect(updates).toHaveLength(5);
  expect(h.services.rootRoom.read().roomId).toBe(dmB);
  void updates[4]!();
  expect(h.services.rootRoom.read().roomId).toBe("cccccc");
  h.services.dispose();
});

test("coming back to a room by itself reopens the thread you left; a link still goes where it says", async () => {
  const h = fixture("http://vb.test/b/aaaaaa");
  h.services.start();
  await settle();
  await h.services.personal.refresh();
  const email = get(h.services.personal.state).me!.email;
  const room = { ...canonical("aaaaaa", email) };
  room.epics = [{ id: "e1", title: "E1", tasks: [] }];
  h.connections[0]!.callbacks.onEvent(event(room));
  const shell = adapter();
  h.services.attachRoom(h.services.roomScope()!, shell.owner);
  h.services.actions.selectThread("e1");
  expect(h.visits.last(email, "aaaaaa")).toBe("e1");
  expect(h.visits.recent(email, "aaaaaa")).toEqual(["e1"]);
  h.services.actions.navigate({ roomId: "bbbbbb" });
  expect(applicationRoute(h.history.at(-1)!)).toMatchObject({
    target: { roomId: "bbbbbb", thread: "main" },
  });
  h.connections.at(-1)!.callbacks.onEvent(event(canonical("bbbbbb", email)));
  h.services.attachRoom(h.services.roomScope()!, adapter().owner);
  h.services.actions.navigate({ roomId: "aaaaaa" });
  expect(new URL(h.history.at(-1)!, "http://vb.test").search).toBe("?t=e1");
  h.services.actions.navigate({ roomId: "bbbbbb" });
  h.services.actions.navigate({ roomId: "aaaaaa", thread: "main" });
  expect(new URL(h.history.at(-1)!, "http://vb.test").search).toBe("");
  h.services.dispose();
});

test("the Inbox's peek reads and saves the room's saved copy, for the signed-in account only", async () => {
  const saved = new Map<string, Room>();
  const loads: string[] = [];
  const cache: RoomCache = {
    load: async (account, id) => {
      loads.push(`${account}/${id}`);
      const room = saved.get(id);
      return room && room.me === account ? room : null;
    },
    save: (account, room) => void saved.set(room.id, { ...room, me: account }),
    drop: (id) => void saved.delete(id),
    keep: () => {},
    clear: () => saved.clear(),
  };
  const h = fixture("http://vb.test/", "development", undefined, cache);
  // Before /api/me: no account, nothing read.
  expect(await h.services.peekReplica.load("aaaaaa")).toBeNull();
  expect(loads).toEqual([]);
  h.services.start();
  await settle();
  const account = get(h.services.personal.state).me!.email;
  h.services.peekReplica.save(canonical("aaaaaa", account));
  h.services.peekReplica.save(canonical("bbbbbb", "other@test.com"));
  h.services.peekReplica.save({
    ...canonical("cccccc", account),
    members: ["other@test.com"],
  });
  expect([...saved.keys()]).toEqual(["aaaaaa"]);
  expect((await h.services.peekReplica.load("aaaaaa"))?.id).toBe("aaaaaa");
  expect(loads).toEqual([`${account}/aaaaaa`]);
});

test("a room reopens the thread you left only soon after; later it opens main", () => {
  let clock = 0;
  const visits = createRoomVisits(null, () => clock);
  visits.enter("a@test.com", "aaaaaa", "e1");
  clock = RESUME_THREAD_MS;
  expect(visits.last("a@test.com", "aaaaaa")).toBe("e1");
  // Coming back to the same thread counts as a new visit.
  visits.enter("a@test.com", "aaaaaa", "e1");
  clock += RESUME_THREAD_MS + 1;
  expect(visits.last("a@test.com", "aaaaaa")).toBeNull();
});

test("the places you had on screen: newest first, once each, ten kept, saved on the device per account", () => {
  const saved = new Map<string, string>(),
    storage = {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => void saved.set(key, value),
      removeItem: (key: string) => void saved.delete(key),
    },
    visits = createRoomVisits(storage);
  visits.enter("a@test.com", "aaaaaa", "main", { room: "Room A" });
  visits.enter("a@test.com", "aaaaaa", "e1", { room: "Room A", title: "E1" });
  visits.enter("a@test.com", "bbbbbb", "main", { room: "Room B" });
  // A suggestion's preview and the old call chat are not places.
  visits.enter("a@test.com", "bbbbbb", "pre:0", { room: "Room B" });
  visits.enter("a@test.com", "bbbbbb", "call", { room: "Room B" });
  // The same thread of the room you left: `last` did not change, the place still goes to the top.
  visits.enter("a@test.com", "aaaaaa", "e1", { room: "Room A", title: "E1" });
  expect(visits.places("a@test.com")).toEqual([
    { roomId: "aaaaaa", thread: "e1", room: "Room A", title: "E1" },
    { roomId: "bbbbbb", thread: "main", room: "Room B", title: "" },
    { roomId: "aaaaaa", thread: "main", room: "Room A", title: "" },
  ]);
  // A reload reads them; another account has its own.
  const reloaded = createRoomVisits(storage);
  expect(reloaded.places("a@test.com")).toEqual(visits.places("a@test.com"));
  expect(reloaded.places("b@test.com")).toEqual([]);
  for (let i = 0; i < 12; i++)
    visits.enter("a@test.com", "cccccc", `t${i}`, { room: "Room C" });
  expect(visits.places("a@test.com")).toHaveLength(10);
  expect(visits.places("a@test.com")[0]).toMatchObject({ thread: "t11" });
  expect(createRoomVisits(storage).places("a@test.com")).toHaveLength(10);
  // Storage that is off or holds something else: the list is empty or lasts for the tab.
  saved.set("vb.places.c@test.com", '{"not":"a list"}');
  expect(createRoomVisits(storage).places("c@test.com")).toEqual([]);
  const blocked = createRoomVisits({
    getItem() {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("blocked");
    },
  });
  blocked.enter("a@test.com", "aaaaaa", "main", { room: "Room A" });
  expect(blocked.places("a@test.com")).toHaveLength(1);
  // Sign-out: the titles go from the device.
  visits.forgetPlaces();
  expect(visits.places("a@test.com")).toEqual([]);
  expect(saved.has("vb.places.a@test.com")).toBe(false);
  // Also for an account whose list this tab did not read yet.
  saved.set("vb.places.d@test.com", "[]");
  createRoomVisits(storage).forgetPlaces("d@test.com");
  expect(saved.has("vb.places.d@test.com")).toBe(false);
});

test("search's recent places leave out the place on screen, so open and Enter goes back and forth between two", async () => {
  const h = fixture("http://vb.test/b/aaaaaa");
  h.services.start();
  await settle();
  await h.services.personal.refresh();
  const email = get(h.services.personal.state).me!.email,
    search = h.services.navigation.search;
  const load = (id: string) => {
    const room = { ...canonical(id, email) };
    if (id === "aaaaaa") room.epics = [{ id: "e1", title: "E1", tasks: [] }];
    h.connections.at(-1)!.callbacks.onEvent(event(room));
    h.services.attachRoom(h.services.roomScope()!, adapter().owner);
  };
  const recent = () => {
    search.open();
    return get(search.state).recent;
  };
  load("aaaaaa");
  // First use: only the place on screen is known, so nothing is listed.
  expect(recent()).toEqual([]);
  search.close();
  h.services.actions.selectThread("e1");
  expect(recent()).toEqual([
    { roomId: "aaaaaa", thread: "main", room: "aaaaaa", title: "" },
  ]);
  search.close();
  h.services.actions.navigate({ roomId: "bbbbbb" });
  load("bbbbbb");
  for (const [place, href] of [
    [{ roomId: "aaaaaa", thread: "e1", title: "E1" }, "/b/aaaaaa?t=e1"],
    [{ roomId: "bbbbbb", thread: "main" }, "/b/bbbbbb"],
    [{ roomId: "aaaaaa", thread: "e1" }, "/b/aaaaaa?t=e1"],
    [{ roomId: "bbbbbb", thread: "main" }, "/b/bbbbbb"],
  ] as const) {
    expect(recent()[0]).toMatchObject(place);
    expect(get(search.state).selected).toBe(0);
    search.activate();
    const url = new URL(h.history.at(-1)!);
    expect(url.pathname + url.search).toBe(href);
    load(place.roomId);
  }
  // On the home no place is on screen: the last one is first.
  h.services.actions.home();
  expect(recent()[0]).toMatchObject({ roomId: "bbbbbb", thread: "main" });
  h.services.dispose();
});
