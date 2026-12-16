import { expect, test } from "bun:test";
import { get } from "svelte/store";
import type { Room } from "../shared/room";
import {
  createAgentsApi,
  AgentsFailure,
  type AgentsApi,
} from "../web/features/agents/api";
import { createAgentAccountSession } from "../web/features/agents/account";
import {
  createAgentLease,
  type AgentClock,
} from "../web/features/agents/lease";
import { createSandboxCredentials } from "../web/features/sandboxes/credentials";
import {
  createSandboxSession,
  sandboxIdentity,
  type SandboxCard,
} from "../web/features/sandboxes/session";
import {
  createTerminalSession,
  type TerminalSocket,
} from "../web/features/sandboxes/terminalSession";
import type { TerminalRenderer } from "../web/features/sandboxes/terminalRenderer";
import {
  terminalEndpoint,
  terminalProtocols,
  terminalDimensions,
  terminalControl,
} from "../web/features/sandboxes/terminalProtocol";
import { agentQueue } from "../web/features/agents/model";
import { permissionAsk } from "../web/features/chat/privacy";
import { sandboxStateText } from "../web/features/sandboxes/copy";
import { sandboxLog } from "../web/features/sandboxes/log";
import { createRoomAgentSession } from "../web/features/agents/room";
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function clock() {
  let now = 0;
  const timers = new Map<number, { at: number; fn(): void }>();
  let id = 0;
  const owner: AgentClock = {
    now: () => now,
    schedule(fn, ms) {
      const key = ++id;
      timers.set(key, { at: now + ms, fn });
      return key;
    },
    cancel(handle) {
      if (typeof handle === "number") timers.delete(handle);
    },
  };
  return {
    owner,
    advance(ms: number) {
      now += ms;
      for (const [key, timer] of [...timers])
        if (timer.at <= now && timers.delete(key)) timer.fn();
    },
  };
}
const flush = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};
const card = (): SandboxCard => ({
  id: "vm-one",
  vm_id: "external-one",
  name: "one",
  state: "running",
  ready: true,
  created_at: 0,
  rate: 0.13,
  cost: 0,
});
const fixtureRoom = (): Room => ({
  id: "room",
  me: "me@test",
  book: { title: "Room", owner: "me@test" },
  members: ["me@test"],
  names: {},
  online: [],
  typing: {},
  messages: [],
  epics: [],
  suggestions: [],
  polls: {},
});
function apiFixture() {
  let cards = [card()];
  const api: AgentsApi = {
    identity: async () => "me@test",
    grants: async () => ({ agents: [], last_used: null }),
    revoke: async () => ({ ok: true, removed: 0 }),
    room: async () => ({ claude_on: false, agents: [], sandboxes: [] }),
    focus: async () => ({ ok: true }),
    toggle: async (_id, on) => ({ ok: true, claude_on: on }),
    delivery: async () => ({ ok: true }),
    sandboxes: async () => ({
      connected: true,
      claude: true,
      sandboxes: cards,
    }),
    create: async () => ({
      ok: true,
      id: "new",
      vm_id: "external-new",
      name: "new",
    }),
    power: async () => ({ ok: true }),
    setup: async () => ({ ok: true, log: "ready" }),
    remove: async () => ({ ok: true }),
    terminal: async () => ({
      url: "wss://api.freestyle.sh/v5/vms/external-one/pty?slug=claude&exec=claude",
      token: "private-token",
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
    setAgentAvatar: async () => ({ ok: true as const }),
    removeAgent: async () => ({ ok: true as const }),
  };
  return {
    api,
    cards(value: SandboxCard[]) {
      cards = value;
    },
  };
}
test("sandbox states have explicit English/Portuguese copy including partial and future states", () => {
  expect(sandboxStateText("creating", "en")).toBe("creating");
  expect(sandboxStateText("error", "en")).toBe("error");
  expect(sandboxStateText(null, "en")).toBe("unknown state");
  expect(sandboxStateText("future", "en")).toBe("unknown state (future)");
  expect(sandboxStateText("creating", "pt")).toBe("criando");
  expect(sandboxStateText("error", "pt")).toBe("erro");
});
test("terminal destination and control validation preserves VM identity and local-only mocks", () => {
  const url =
    "wss://api.freestyle.sh/v5/vms/external-one/pty?slug=claude&exec=claude";
  expect(
    terminalEndpoint(url, "https://chat.decocms.com", "external-one").hostname,
  ).toBe("api.freestyle.sh");
  expect(() =>
    terminalEndpoint(url, "https://chat.decocms.com", "other"),
  ).toThrow();
  expect(() =>
    terminalEndpoint(
      url.replace("api.freestyle.sh", "evil.test"),
      "https://chat.decocms.com",
      "external-one",
    ),
  ).toThrow();
  expect(() =>
    terminalEndpoint(
      "ws://localhost:123/v5/vms/external-one/pty?slug=claude&exec=claude",
      "https://chat.decocms.com",
      "external-one",
    ),
  ).toThrow();
  expect(
    terminalEndpoint(
      "ws://localhost:123/mock/v5/vms/external-one/pty?slug=claude&exec=claude",
      "http://localhost:8797",
      "external-one",
    ).protocol,
  ).toBe("ws:");
  expect(terminalProtocols("secret")).toEqual([
    "freestyle-pty",
    "freestyle-identity.c2VjcmV0",
  ]);
  expect(terminalDimensions(Infinity, 4)).toBe(false);
  expect(terminalDimensions(80, 24)).toBe(true);
  expect(terminalControl('{"type":"sessionInfo"}')).toBe("connected");
  expect(terminalControl('{"type":"unknown"}')).toBeNull();
});
test("owner deadline settles even when transport ignores abort and late callbacks cannot replace it", async () => {
  const time = clock(),
    pending = deferred<string>(),
    lease = createAgentLease(time.owner);
  const result = lease
    .run(() => pending.promise, 20_000)
    .catch((error: Error) => error.message);
  await flush();
  time.advance(20_000);
  expect(await result).toBe("timeout");
  pending.resolve("late");
  await flush();
});
test("sandbox power waits for own ACK and canonical desired state; uncertainty prevents duplicate toggle", async () => {
  const time = clock(),
    fixture = apiFixture(),
    credentials = createSandboxCredentials("me@test", fixture.api, {
      clock: time.owner,
    });
  const pending = deferred<{ ok: true }>();
  let writes = 0;
  fixture.api.power = async () => {
    writes++;
    return pending.promise;
  };
  const owner = createSandboxSession(
    "me@test",
    "room",
    fixture.api,
    credentials,
    { clock: time.owner },
  );
  await owner.refresh();
  const work = owner.power("vm-one", "pause", sandboxIdentity(card()));
  await flush();
  fixture.cards([{ ...card(), state: "paused" }]);
  await owner.refresh(true);
  expect(get(owner.state).phase).toBe("pending");
  time.advance(20_000);
  await work;
  expect(get(owner.state).phase).toBe("unconfirmed");
  await owner.power(
    "vm-one",
    "start",
    sandboxIdentity({ ...card(), state: "paused" }),
  );
  expect(writes).toBe(1);
  pending.resolve({ ok: true });
  await flush();
  expect(get(owner.state).phase).toBe("unconfirmed");
  owner.dispose();
  credentials.dispose();
});
test("sandbox denial cannot be undone by a cached membership update", async () => {
  const fixture = apiFixture(),
    credentials = createSandboxCredentials("me@test", fixture.api);
  fixture.api.sandboxes = async () => {
    throw new AgentsFailure("denied", 403);
  };
  const owner = createSandboxSession(
    "me@test",
    "room",
    fixture.api,
    credentials,
  );
  await owner.refresh();
  owner.authorize(true);
  expect(owner.current()).toBe(false);
  expect(get(owner.state).data).toBeNull();
  fixture.api.sandboxes = async () => ({
    connected: true,
    claude: true,
    sandboxes: [card()],
  });
  await owner.refresh(true);
  expect(owner.current()).toBe(true);
  owner.dispose();
  credentials.dispose();
});
test("room denial stays latched across old canonical snapshots and recovers only on fresh authorized HTTP", async () => {
  const fixture = apiFixture(),
    account = createAgentAccountSession("me@test", { api: fixture.api }),
    credentials = createSandboxCredentials("me@test", fixture.api);
  fixture.api.room = async () => {
    throw new AgentsFailure("denied", 403);
  };
  const owner = createRoomAgentSession(
      "me@test",
      "room",
      fixture.api,
      account,
      { origin: "https://chat.decocms.com" },
    ),
    room = fixtureRoom();
  owner.sync(room, "main", [], false, false);
  await flush();
  owner.sync({ ...room }, "main", [], false, false);
  expect(owner.current()).toBe(false);
  fixture.api.room = async () => ({
    claude_on: false,
    agents: [],
    sandboxes: [],
  });
  await owner.refresh(true);
  expect(owner.current()).toBe(true);
  owner.dispose();
  account.dispose();
  credentials.dispose();
});
test("secret rejection is localized state without retaining credential or raw server text", async () => {
  const fixture = apiFixture();
  fixture.api.saveKey = async () => {
    throw new AgentsFailure("received secret-private", 400);
  };
  const owner = createSandboxCredentials("me@test", fixture.api);
  owner.sync(false, false);
  await owner.write("key", "secret-private");
  expect(get(owner.state).phase).toBe("error");
  expect(JSON.stringify(get(owner.state)).includes("secret-private")).toBe(
    false,
  );
  owner.dispose();
});
test("setup log projection removes known credentials and bounds visible historical output", () => {
  expect(
    sandboxLog("CLAUDE_CODE_OAUTH_TOKEN=sk-ant-secret api_key=secret123"),
  ).toBe("CLAUDE_CODE_OAUTH_TOKEN=[redacted] api_key=[redacted]");
  expect(sandboxLog("x".repeat(80_000)).length).toBe(64_000);
});
test("terminal hung factory has an owner deadline and disposes a late renderer", async () => {
  const time = clock(),
    fixture = apiFixture(),
    pending = deferred<TerminalRenderer>();
  let disposed = 0;
  const renderer: TerminalRenderer = {
    cols: 80,
    rows: 24,
    write() {},
    focus() {},
    input() {},
    dispose() {
      disposed++;
    },
  };
  const owner = createTerminalSession("me@test", "room", fixture.api, {
    clock: time.owner,
    origin: "https://chat.decocms.com",
    current: () => true,
    canOpen: () => true,
  });
  owner.open(card());
  const work = owner.mount(() => pending.promise, get(owner.state).generation);
  await flush();
  time.advance(20_000);
  await work;
  expect(get(owner.state).phase).toBe("error");
  pending.resolve(renderer);
  await flush();
  expect(disposed).toBe(1);
  owner.dispose();
});
test("old terminal control ticket cannot write to a newer connection", async () => {
  const fixture = apiFixture(),
    sent: (string | ArrayBufferLike | Blob | ArrayBufferView)[] = [];
  const socket: TerminalSocket = {
    readyState: 1,
    binaryType: "arraybuffer",
    onopen: null,
    onmessage: null,
    onerror: null,
    onclose: null,
    send(value) {
      sent.push(value);
    },
    close() {},
  };
  const renderer: TerminalRenderer = {
    cols: 80,
    rows: 24,
    write() {},
    focus() {},
    input() {},
    dispose() {},
  };
  const owner = createTerminalSession("me@test", "room", fixture.api, {
    origin: "https://chat.decocms.com",
    current: () => true,
    canOpen: () => true,
    socket: () => socket,
  });
  owner.open(card());
  const old = get(owner.state).generation;
  owner.open(card());
  const next = get(owner.state).generation;
  await owner.mount(async () => renderer, next);
  owner.key("Esc", old);
  expect(sent.length).toBe(0);
  owner.key("Esc", next);
  expect(sent.length).toBe(1);
  owner.dispose();
});
test("denied room retry has a deadline and preserves its denial latch after network failure", async () => {
  const time = clock(),
    fixture = apiFixture(),
    account = createAgentAccountSession("me@test", {
      api: fixture.api,
      clock: time.owner,
    }),
    credentials = createSandboxCredentials("me@test", fixture.api, {
      clock: time.owner,
    });
  fixture.api.room = async () => {
    throw new AgentsFailure("denied", 403);
  };
  const owner = createRoomAgentSession(
    "me@test",
    "room",
    fixture.api,
    account,
    { origin: "https://chat.decocms.com", clock: time.owner },
  );
  owner.sync(fixtureRoom(), "main", [], false, false);
  await flush();
  fixture.api.room = () => new Promise(() => {});
  const retry = owner.refresh(true);
  await flush();
  time.advance(20_000);
  await retry;
  expect(get(owner.state).loading).toBe(false);
  expect(get(owner.state).readError).toBe("read-failed");
  expect(owner.current()).toBe(false);
  owner.dispose();
  account.dispose();
  credentials.dispose();
});
test("inferred Agent API keeps credential in POST body and validates response metadata", async () => {
  const calls: {
    url: string;
    method: string;
    body: string;
    cache: RequestCache;
  }[] = [];
  const api = createAgentsApi(async (input, init) => {
    const request = new Request(
      new URL(
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url,
        "https://chat.decocms.com",
      ),
      init,
    );
    calls.push({
      url: request.url,
      method: request.method,
      body: await request.text(),
      cache: request.cache,
    });
    return new Response(
      JSON.stringify(
        request.method === "GET"
          ? { agents: [], last_used: null }
          : { ok: true },
      ),
      { headers: { "Content-Type": "application/json" } },
    );
  });
  await api.saveKey("private-key");
  expect(calls[0]?.url.includes("private-key")).toBe(false);
  expect(calls[0]?.method).toBe("POST");
  expect(JSON.parse(calls[0]?.body || "{}")).toEqual({ key: "private-key" });
  await api.grants();
  expect(calls[1]?.cache).toBe("no-store");
});
test("old renderer cancellation cannot abort a new terminal mount", async () => {
  const fixture = apiFixture(),
    oldRenderer = deferred<TerminalRenderer>();
  let oldDisposed = 0;
  const signals: AbortSignal[] = [];
  const old: TerminalRenderer = {
      cols: 80,
      rows: 24,
      write() {},
      input() {},
      focus() {},
      dispose() {
        oldDisposed++;
      },
    },
    next: TerminalRenderer = { ...old, dispose() {} };
  const socket: TerminalSocket = {
    readyState: 1,
    binaryType: "arraybuffer",
    onopen: null,
    onclose: null,
    onerror: null,
    onmessage: null,
    close() {},
    send() {},
  };
  const owner = createTerminalSession("me@test", "room", fixture.api, {
    origin: "https://chat.decocms.com",
    current: () => true,
    canOpen: () => true,
    socket: () => socket,
  });
  owner.open(card());
  const first = owner.mount(
    () => oldRenderer.promise,
    get(owner.state).generation,
  );
  await flush();
  owner.open(card());
  const second = owner.mount(async (_callbacks, signal) => {
    signals.push(signal);
    return next;
  }, get(owner.state).generation);
  await first;
  await second;
  expect(signals[0]?.aborted).toBe(false);
  expect(get(owner.state).phase).toBe("connecting");
  oldRenderer.resolve(old);
  await flush();
  expect(oldDisposed).toBe(1);
  owner.dispose();
});
test("account replacement synchronously fences old grant replies and clears metadata", async () => {
  const { createAgentsService } =
    await import("../web/features/agents/service");
  const fixture = apiFixture(),
    pending = deferred<Awaited<ReturnType<AgentsApi["grants"]>>>();
  fixture.api.grants = () => pending.promise;
  const service = createAgentsService({
      origin: "https://chat.decocms.com",
      api: fixture.api,
    }),
    first = service.account("first@test")!;
  const work = first.refresh();
  await flush();
  const next = service.account("next@test")!;
  pending.resolve({
    agents: [{ id: "old-private-grant", client: "old", connected_at: 1 }],
    last_used: null,
  });
  await work;
  await flush();
  expect(get(first.state).grants).toBeNull();
  expect(next.account).toBe("next@test");
  expect(get(next.state).grants).toBeNull();
  service.dispose();
});
test("shared session rejection clears account grants immediately; unrelated membership failures do not globally erase them", async () => {
  const { UNAUTHENTICATED } = await import("../shared/schemas");
  const fixture = apiFixture();
  fixture.api.grants = async () => ({
    agents: [{ id: "private", client: "my agent", connected_at: 1 }],
    last_used: null,
  });
  let unauthorized = 0;
  const owner = createAgentAccountSession("me@test", {
    api: fixture.api,
    onUnauthorized: () => {
      unauthorized++;
    },
  });
  await owner.refresh();
  fixture.api.grants = async () => {
    throw new AgentsFailure("forbidden", 403);
  };
  await owner.refresh(true);
  expect(owner.current()).toBe(true);
  expect(get(owner.state).grants?.agents[0]?.id).toBe("private");
  fixture.api.grants = async () => {
    throw new AgentsFailure(UNAUTHENTICATED.error, 401);
  };
  await owner.refresh(true);
  expect(owner.current()).toBe(false);
  expect(get(owner.state).grants).toBeNull();
  expect(unauthorized).toBe(1);
  fixture.api.grants = async () => ({ agents: [], last_used: null });
  await owner.refresh(true);
  expect(owner.current()).toBe(true);
  owner.dispose();
});
test("known session loss from toggle clears shared room/account/wait/credential projections and ignores cached room authority", async () => {
  const { createAgentsService } =
      await import("../web/features/agents/service"),
    { UNAUTHENTICATED } = await import("../shared/schemas");
  const fixture = apiFixture();
  fixture.api.grants = async () => ({
    agents: [{ id: "private", client: "mine", connected_at: 1 }],
    last_used: null,
  });
  const service = createAgentsService({
    origin: "https://chat.decocms.com",
    api: fixture.api,
  });
  const account = service.account("me@test")!;
  await account.refresh();
  const room = fixtureRoom(),
    owner = service.sync(room, "main", [], false, false, async () => ({
      ok: true,
    }))!;
  await owner.refresh();
  // Settings › Cloud agents for the same room, open while the session is lost.
  const cloud = service.cloud("me@test", "room")!;
  await cloud.sandboxes.refresh();
  fixture.api.toggle = async () => {
    throw new AgentsFailure(UNAUTHENTICATED.error, 401);
  };
  await owner.toggle();
  expect(account.current()).toBe(false);
  expect(get(account.state).grants).toBeNull();
  expect(get(owner.state).room).toBeNull();
  expect(get(owner.state).waits.length).toBe(0);
  expect(get(cloud.sandboxes.state).data).toBeNull();
  expect(cloud.credentials.current()).toBe(false);
  expect(get(cloud.terminal.state).open).toBe(false);
  service.sync({ ...room }, "main", [], false, false, async () => ({
    ok: true,
  }));
  expect(owner.current()).toBe(false);
  expect(get(owner.state).room).toBeNull();
  service.dispose();
});
test("initial terminal focus is owned and respects intervening user intent", async () => {
  const fixture = apiFixture();
  let focus = 0,
    allowed = true;
  const socket: TerminalSocket = {
    readyState: 1,
    binaryType: "arraybuffer",
    onopen: null,
    onclose: null,
    onerror: null,
    onmessage: null,
    close() {},
    send() {},
  };
  const renderer: TerminalRenderer = {
    cols: 80,
    rows: 24,
    write() {},
    input() {},
    focus() {
      focus++;
    },
    dispose() {},
  };
  const owner = createTerminalSession("me@test", "room", fixture.api, {
    origin: "https://chat.decocms.com",
    current: () => true,
    canOpen: () => true,
    socket: () => socket,
  });
  owner.open(card());
  await owner.mount(
    async () => renderer,
    get(owner.state).generation,
    () => allowed,
  );
  if (socket.onopen) Reflect.apply(socket.onopen, socket, [new Event("open")]);
  expect(focus).toBe(1);
  owner.open(card());
  await owner.mount(
    async () => renderer,
    get(owner.state).generation,
    () => allowed,
  );
  allowed = false;
  if (socket.onopen) Reflect.apply(socket.onopen, socket, [new Event("open")]);
  expect(focus).toBe(1);
  owner.dispose();
});
test("toggle membership refusal revokes only this room and preserves authorized account grant metadata", async () => {
  const { createAgentsService } =
    await import("../web/features/agents/service");
  const fixture = apiFixture(),
    service = createAgentsService({
      origin: "https://chat.decocms.com",
      api: fixture.api,
    }),
    account = service.account("me@test")!;
  await account.refresh();
  const owner = service.sync(
    fixtureRoom(),
    "main",
    [],
    false,
    false,
    async () => ({ ok: true }),
  )!;
  await owner.refresh();
  fixture.api.toggle = async () => {
    throw new AgentsFailure("forbidden", 403);
  };
  await owner.toggle();
  expect(owner.current()).toBe(false);
  expect(get(owner.state).room).toBeNull();
  expect(account.current()).toBe(true);
  expect(get(account.state).grants !== null).toBe(true);
  service.dispose();
});
test("canonical membership removal clears retained room projections and stale snapshots cannot reopen them", async () => {
  const fixture = apiFixture(),
    account = createAgentAccountSession("me@test", { api: fixture.api }),
    credentials = createSandboxCredentials("me@test", fixture.api),
    owner = createRoomAgentSession("me@test", "room", fixture.api, account, {
      origin: "https://chat.decocms.com",
    });
  const room = fixtureRoom();
  owner.sync(room, "main", [], false, false);
  await owner.refresh();
  owner.sync({ ...room, members: [] }, "main", [], false, false);
  expect(get(owner.state).room).toBeNull();
  expect(get(owner.state).data).toBeNull();
  expect(owner.current()).toBe(false);
  owner.dispose();
  account.dispose();
  credentials.dispose();
});
test("global denial recovery cannot accept cookie B identity-free grants for captured account A", async () => {
  const { UNAUTHENTICATED } = await import("../shared/schemas");
  const fixture = apiFixture();
  let email = "other@test",
    grantReads = 0;
  const owner = createAgentAccountSession("me@test", { api: fixture.api });
  fixture.api.grants = async () => {
    throw new AgentsFailure(UNAUTHENTICATED.error, 401);
  };
  await owner.refresh();
  fixture.api.grants = async () => {
    grantReads++;
    return {
      agents: [{ id: "other-private", client: "B", connected_at: 1 }],
      last_used: null,
    };
  };
  fixture.api.identity = async () => email;
  await owner.refresh(true);
  expect(owner.current()).toBe(false);
  expect(get(owner.state).grants).toBeNull();
  expect(grantReads).toBe(0);
  email = "me@test";
  fixture.api.grants = async () => {
    grantReads++;
    return { agents: [], last_used: null };
  };
  await owner.refresh(true);
  expect(owner.current()).toBe(true);
  expect(grantReads).toBe(1);
  owner.dispose();
});
test("identity change during recovering read rejects its result and late identity proof after disposal is inert", async () => {
  const { UNAUTHENTICATED } = await import("../shared/schemas");
  const fixture = apiFixture(),
    owner = createAgentAccountSession("me@test", { api: fixture.api });
  fixture.api.grants = async () => {
    throw new AgentsFailure(UNAUTHENTICATED.error, 401);
  };
  await owner.refresh();
  let proofs = 0;
  fixture.api.identity = async () =>
    ++proofs === 1 ? "me@test" : "other@test";
  fixture.api.grants = async () => ({
    agents: [{ id: "untrusted-result", client: "changed", connected_at: 1 }],
    last_used: null,
  });
  await owner.refresh(true);
  expect(owner.current()).toBe(false);
  expect(get(owner.state).grants).toBeNull();
  const pending = deferred<string>();
  fixture.api.identity = () => pending.promise;
  const work = owner.refresh(true);
  await flush();
  owner.dispose();
  pending.resolve("me@test");
  await work;
  await flush();
  expect(get(owner.state).grants).toBeNull();
});
test("shared global denial also gates a newly created cached-room actor before exposing projections", async () => {
  const { createAgentsService } =
      await import("../web/features/agents/service"),
    { UNAUTHENTICATED } = await import("../shared/schemas");
  const fixture = apiFixture(),
    service = createAgentsService({
      origin: "https://chat.decocms.com",
      api: fixture.api,
    });
  const account = service.account("me@test")!;
  fixture.api.grants = async () => {
    throw new AgentsFailure(UNAUTHENTICATED.error, 401);
  };
  await account.refresh();
  let roomReads = 0;
  fixture.api.identity = async () => "cookie-b@test";
  fixture.api.room = async () => {
    roomReads++;
    return { claude_on: true, agents: [], sandboxes: [] };
  };
  const owner = service.sync(
    { ...fixtureRoom(), id: "unseen-room" },
    "main",
    [],
    false,
    false,
    async () => ({ ok: true }),
  )!;
  expect(owner.current()).toBe(false);
  expect(get(owner.state).room).toBeNull();
  await owner.refresh();
  expect(owner.current()).toBe(false);
  expect(get(owner.state).room).toBeNull();
  expect(get(owner.state).data).toBeNull();
  expect(roomReads).toBe(0);
  service.dispose();
});

test("queue excludes server-marked approval replies even when the parent question is outside the loaded history", () => {
  const room = fixtureRoom();
  room.messages = [
    {
      id: 1,
      thread: "main",
      author: room.me,
      ts: 100,
      text: "Aprovar",
      reply_to: 999,
      answers_ask: true,
    },
    {
      id: 2,
      thread: "main",
      author: room.me,
      ts: 101,
      text: "Please investigate",
    },
  ];
  expect(agentQueue(room, 200).map((item) => item.message.id)).toEqual([2]);
});

test("the queue of random rooms is the one that reading all the acks for each message gives", () => {
  const scan = (room: Room, now: number) => {
    const seen = new Set<number>();
    return [...room.messages, ...(room.origins ?? [])]
      .filter((message) => {
        if (seen.has(message.id)) return false;
        seen.add(message.id);
        const parent = message.reply_to
          ? [...room.messages, ...(room.origins ?? [])].find(
              (m) => m.id === message.reply_to,
            )
          : undefined;
        return (
          message.author === room.me &&
          !message.kind &&
          !message.answers_ask &&
          !!message.text &&
          message.ts > now - 48 * 3600e3 &&
          !(parent && permissionAsk(parent))
        );
      })
      .map((message) => {
        const acks = (room.acks ?? []).filter(
          (ack) => ack.email === room.me && ack.msg_id === message.id,
        );
        const has = (status: string) =>
          acks.some((ack) => ack.status === status);
        const phase =
          has("done") || has("idle") || has("dismissed")
            ? null
            : has("blocked")
              ? "blocked"
              : has("doing")
                ? "doing"
                : "queued";
        return { message, phase };
      })
      .filter((item) => item.phase !== null);
  };
  let seed = 11;
  const rand = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const now = 100 * 3600e3;
  const statuses = ["doing", "done", "idle", "blocked", "dismissed", "queued"];
  for (let round = 0; round < 200; round++) {
    const room = fixtureRoom();
    const people = [room.me, "other@x.com"];
    const n = 1 + rand(40);
    const lines = Array.from({ length: n }, (_, i) => ({
      id: 1 + rand(n + 3),
      thread: "main",
      author: people[rand(2)],
      ts: now - rand(60) * 3600e3,
      text: rand(6) ? "do it" : "",
      ...(rand(5) ? {} : { kind: "agent" as const }),
      ...(rand(8) ? {} : { answers_ask: true }),
      ...(rand(3)
        ? {}
        : {
            reply_to: 1 + rand(n + 3),
            ...(rand(2)
              ? {}
              : {
                  text: "\u23f8 ok",
                  choices: '{"options":["Aprovar","Negar"]}',
                }),
          }),
    }));
    room.messages = lines.slice(0, rand(n + 1));
    room.origins = rand(2) ? lines.slice(rand(n + 1)) : undefined;
    room.acks = Array.from({ length: rand(30) }, () => ({
      msg_id: 1 + rand(n + 3),
      email: people[rand(2)],
      status: statuses[rand(statuses.length)],
      ts: 0,
    })) as unknown as Room["acks"];
    expect(agentQueue(room, now)).toEqual(scan(room, now));
  }
});

test("the @ list has every agent you call here: sandboxes, the runner's agents and the ones a session opened by hand (Gimenes #6546)", async () => {
  const { callableAgents } = await import("../web/features/agents/model");
  const data = {
    sandboxes: [{ id: "b1", name: "nuvem", email: "me@x.com" }],
    mine: [
      { id: "a1", name: "claude", kind: "claude", managed: true, on: true },
      { id: "a2", name: "codex", kind: "codex", managed: true, on: true },
      {
        id: "a3",
        name: "claude-3",
        kind: "claude",
        managed: false,
        on: true,
        listening: true,
        process: "s_1",
      },
      // An agent switched off here: no name to call.
      { id: "a4", name: "claude-9", kind: "claude", managed: false, on: false },
    ],
    agents: [
      {
        id: "s_1",
        name: "claude-3",
        email: "me@x.com",
        agent: "a3",
        listening: true,
      },
      { name: "claude", email: "ana@x.com" },
    ],
  } as unknown as Parameters<typeof callableAgents>[0];
  expect(callableAgents(data, "me@x.com")).toEqual([
    { name: "nuvem", email: "me@x.com", sandbox: true, kind: "claude" },
    // An agent carries its id: a pick from the @ list sends it (refs plan, item 10).
    {
      name: "claude",
      email: "me@x.com",
      sandbox: false,
      kind: "claude",
      agent_id: "a1",
    },
    {
      name: "codex",
      email: "me@x.com",
      sandbox: false,
      kind: "codex",
      agent_id: "a2",
    },
    {
      name: "claude-3",
      email: "me@x.com",
      sandbox: false,
      kind: "claude",
      agent_id: "a3",
    },
  ]);
});

test("the @ list offers exactly the names the agents list shows on (Gimenes #6809)", async () => {
  const { callableAgents, callableOf } =
    await import("../web/features/agents/model");
  // The owner's room on 2026-11-28: two agents on, one off, and Claudes opened by hand, two of them switched off.
  const data = {
    sandboxes: [],
    machines: [{ id: "m1", on: true }],
    mine: [
      {
        id: "a1",
        name: "bugmac",
        kind: "claude",
        machine: "m1",
        managed: true,
        on: true,
        listening: true,
        process: "s_1",
      },
      {
        id: "a2",
        name: "bugmachine",
        kind: "claude",
        machine: "m1",
        managed: true,
        on: true,
      },
      {
        id: "a3",
        name: "codex",
        kind: "codex",
        machine: "m1",
        managed: true,
        on: false,
      },
      {
        id: "a4",
        name: "claude-3",
        kind: "claude",
        machine: "m1",
        managed: false,
        on: false,
      },
      {
        id: "a5",
        name: "claude-4",
        kind: "claude",
        machine: "m1",
        managed: false,
        on: false,
      },
      {
        id: "a6",
        name: "claude-5",
        kind: "claude",
        machine: "m1",
        managed: false,
        on: true,
        listening: true,
        process: "s_5",
      },
    ],
    agents: [
      {
        id: "s_1",
        name: "bugmac",
        email: "me@x.com",
        agent: "a1",
        listening: true,
      },
      {
        id: "s_5",
        name: "claude-5",
        email: "me@x.com",
        agent: "a6",
        machine: "m1",
        listening: true,
      },
    ],
  } as unknown as Parameters<typeof callableAgents>[0];
  const shownOn = callableOf(data, "me@x.com")
    .filter((row) => row.on)
    .map((row) => row.name);
  const offered = callableAgents(data, "me@x.com").map((agent) => agent.name);
  expect(offered).toEqual(shownOn);
  // Each with the kind its row has: the @ list draws the same mark as the list.
  expect(
    callableAgents(data, "me@x.com").map((agent) => [agent.name, agent.kind]),
  ).toEqual(
    callableOf(data, "me@x.com")
      .filter((row) => row.on)
      .map((row) => [row.name, row.kind]),
  );
  expect(offered).toEqual(["bugmac", "bugmachine", "claude-5"]);
  // The server's rows (`callable`) win over the old fields, with the same rule.
  const served = {
    ...data,
    callable: callableOf(data, "me@x.com"),
  } as Parameters<typeof callableAgents>[0];
  expect(callableAgents(served, "me@x.com").map((a) => a.name)).toEqual(
    offered,
  );
});

test("callableRows: one row per @name, one rule for on and listening (Gimenes #6546)", async () => {
  const { callableRows } = await import("../shared/callable");
  const ctx = { tokens: 21, window: 100, at: 1, limits: null };
  const data = {
    sandboxes: [
      { id: "b1", name: "nuvem", email: "me@x.com", state: "running" },
      { id: "b2", name: "dela", email: "ana@x.com", state: "paused" },
    ],
    machines: [{ id: "sb_b1", on: false }],
    mine: [
      {
        id: "e1",
        name: "claude",
        kind: "claude",
        machine: "m1",
        managed: true,
        on: true,
        listening: true,
        process: "a1",
      },
      // Off here: not listening, whatever its process does.
      {
        id: "e2",
        name: "codex",
        kind: "codex",
        machine: "m1",
        managed: true,
        on: false,
        listening: false,
        process: "a3",
      },
      {
        id: "e3",
        name: "claude-2",
        kind: "claude",
        machine: "m1",
        managed: true,
        on: true,
        listening: false,
      },
      // A session opened by hand, listening.
      {
        id: "e5",
        name: "claude-5",
        kind: "claude",
        machine: "m1",
        managed: false,
        on: true,
        listening: true,
        process: "a4",
      },
      // A name a sandbox already has: one row per name.
      {
        id: "e6",
        name: "nuvem",
        kind: "claude",
        machine: "m1",
        managed: true,
        on: true,
      },
    ],
    agents: [
      {
        id: "a1",
        name: "claude",
        email: "me@x.com",
        agent: "e1",
        machine: "m1",
        listening: true,
        context: ctx,
      },
      {
        id: "a3",
        name: "codex",
        email: "me@x.com",
        agent: "e2",
        machine: "m1",
        listening: true,
      },
      {
        id: "a4",
        name: "claude-5",
        email: "me@x.com",
        agent: "e5",
        machine: "m1",
        listening: true,
        client: "claude-code",
      },
      // The sandbox's process: listed on the sandbox, not again.
      {
        id: "a6",
        name: "nuvem-proc",
        email: "me@x.com",
        machine: "sb_b1",
        listening: true,
      },
      // Another person's agent: theirs to call, not yours.
      { name: "claude", email: "ana@x.com", listening: true },
    ],
  } as unknown as Parameters<typeof callableRows>[0];
  const rows = callableRows(data, "me@x.com");
  expect(
    rows.map((r) => [r.name, r.source, r.on, r.listening, r.process]),
  ).toEqual([
    ["nuvem", "sandbox", false, false, "a6"],
    ["dela", "sandbox", false, false, null],
    ["claude", "agent", true, true, "a1"],
    ["codex", "agent", false, false, null],
    ["claude-2", "agent", true, false, null],
    ["claude-5", "agent", true, true, "a4"],
  ]);
  expect(rows.find((r) => r.name === "claude")?.context).toEqual(ctx);
  expect(rows.filter((r) => r.listening).length).toBe(2);
});

test("liveAgents: one per name, switch on, so the footer and ✻ count what the list shows (Gimenes #6546)", async () => {
  const { liveAgents, agentPresence } =
    await import("../web/features/agents/model");
  const data = {
    claude_on: true,
    sandboxes: [],
    mine: [
      {
        id: "e1",
        name: "claude",
        kind: "claude",
        machine: "m1",
        on: true,
        listening: true,
        process: "a1",
      },
      {
        id: "e2",
        name: "codex",
        kind: "codex",
        machine: "m1",
        on: false,
        listening: false,
      },
    ],
    agents: [
      {
        id: "a1",
        name: "claude",
        email: "me@x.com",
        agent: "e1",
        listening: true,
        seen_at: 0,
      },
      {
        id: "a3",
        name: "codex",
        email: "me@x.com",
        agent: "e2",
        listening: true,
        seen_at: 0,
      },
    ],
  } as unknown as Parameters<typeof liveAgents>[0];
  expect(liveAgents(data, "me@x.com").map((a) => a.id)).toEqual(["a1"]);
  // Only codex listens, and it is off here: not live.
  const off = {
    ...data!,
    mine: data!.mine!.slice(1),
    agents: data!.agents.slice(1),
  };
  expect(agentPresence(off, "me@x.com", 0).live).toBe(false);
});

test("a sandbox's row takes its kind from the client its process runs (Gimenes #6546)", async () => {
  const { callableRows } = await import("../shared/callable");
  const data = {
    sandboxes: [
      { id: "b1", name: "nuvem", email: "me@x.com", state: "running" },
      { id: "b2", name: "outra", email: "me@x.com", state: "running" },
    ],
    agents: [
      {
        id: "a1",
        email: "me@x.com",
        machine: "sb_b1",
        listening: true,
        client: "codex-cli",
      },
    ],
  } as unknown as Parameters<typeof callableRows>[0];
  expect(callableRows(data, "me@x.com").map((r) => [r.name, r.kind])).toEqual([
    ["nuvem", "codex"],
    ["outra", "claude"],
  ]);
});

test("the header's on/off follows your rows, not the room's old switch (Gimenes #6546)", async () => {
  const { agentPresence, agentStatus } =
    await import("../web/features/agents/model");
  const agent = {
    id: "a1",
    name: "claude",
    email: "me@x.com",
    agent: "e1",
    listening: false,
    seen_at: 0,
  };
  const data = (on: boolean, claude_on: boolean, listening = false) =>
    ({
      claude_on,
      sandboxes: [],
      mine: [
        {
          id: "e1",
          name: "claude",
          kind: "claude",
          machine: "m1",
          on,
          listening,
          process: listening ? "a1" : null,
        },
      ],
      agents: [{ ...agent, listening }],
    }) as unknown as Parameters<typeof agentPresence>[0];
  // The room's switch is on but your only agent is off here: off, and its process seen a minute ago is not "working".
  const off = agentPresence(data(false, true), "me@x.com", 60e3);
  expect(off).toMatchObject({ on: false, around: false, switched: true });
  expect(agentStatus(off, true, 0, 60e3)).toBe("off");
  // Your agent is on while the old switch is off: on, and working (seen a minute ago).
  const on = agentPresence(data(true, false), "me@x.com", 60e3);
  expect(on).toMatchObject({ on: true, around: true, switched: false });
  expect(agentStatus(on, true, 0, 60e3)).toBe("working");
  // A process of it waits here: listening.
  const listening = agentPresence(data(true, false, true), "me@x.com", 60e3);
  expect(agentStatus(listening, true, 0, 60e3)).toBe("listening");
});

test("the Your agents row says working, not opening, while its agent's session works", async () => {
  // A Codex woken by `deco-chat listen --codex-wake` works on a message: its row's stage is "working" (no listen
  // wait now), and the row above it said "Opening Codex…" until it listened again.
  const { footState } = await import("../web/features/agents/model");
  const mac = (working: boolean, online = true) => ({
    online,
    working,
    kind: "computer",
  });
  expect(footState(false, [mac(true)], 0, false)).toBe("working");
  expect(footState(false, [mac(false)], 0, false)).toBe("opening");
  expect(footState(false, [mac(false), mac(true)], 0, false)).toBe("working");
  expect(footState(false, [mac(false, false)], 0, false)).toBe("down");
  expect(footState(false, [mac(true)], 1, false)).toBe("listening");
  expect(footState(false, [mac(false)], 1, true)).toBe("working");
  expect(footState(false, [], 0, false)).toBe("off");
  expect(footState(true, [], 0, false)).toBe("none");
});

test("a discarded room's delayed invalidation cannot abort a new read on return", async () => {
  const { createAgentsService } =
    await import("../web/features/agents/service");
  const fixture = apiFixture(),
    time = clock();
  const pending = deferred<Awaited<ReturnType<AgentsApi["room"]>>>();
  const signals: AbortSignal[] = [];
  fixture.api.room = (id, signal) => {
    if (id === "room" && signal) signals.push(signal);
    return pending.promise;
  };
  const service = createAgentsService({
    origin: "https://chat.decocms.com",
    api: fixture.api,
    clock: time.owner,
  });
  const visit = (id: string) =>
    service.sync(
      { ...fixtureRoom(), id },
      "main",
      [],
      false,
      true,
      async () => ({ ok: true }),
    )!;
  try {
    const first = visit("room");
    await flush();
    service.invalidate("room");
    visit("other");
    const beforeReturn = signals.length;
    const next = visit("room");
    expect(next).not.toBe(first);
    await flush();
    const count = signals.length;
    expect(count).toBe(beforeReturn + 1);
    const current = signals.at(-1)!;
    expect(current.aborted).toBe(false);
    time.advance(600);
    await flush();
    expect(current.aborted).toBe(false);
    expect(signals.length).toBe(count);
    service.invalidate("room");
    time.advance(600);
    await flush();
    expect(current.aborted).toBe(true);
    expect(signals.length).toBe(count + 1);
  } finally {
    service.dispose();
    pending.resolve({ claude_on: false, agents: [], sandboxes: [] });
    await flush();
  }
});

async function reconnectFixture() {
  const { createApplicationPersonalChannel } =
    await import("../web/features/application/personal-channel");
  const { createAgentsService } =
    await import("../web/features/agents/service");
  const { createPersonalSession } =
    await import("../web/features/home/personal");
  const { homeApi, me } = await import("./home-fixtures");
  const time = clock(),
    { api } = apiFixture(),
    email = me().email;
  type Grants = Awaited<ReturnType<AgentsApi["grants"]>>;
  const calls: {
    signal: AbortSignal;
    reply: ReturnType<typeof deferred<Grants>>;
  }[] = [];
  const events: string[] = [];
  let identity = email,
    denied = 0;
  const read = (kind: string) => (signal?: AbortSignal) => {
    if (!signal) throw Error("missing signal");
    events.push(kind);
    const reply = deferred<Grants>();
    calls.push({ signal, reply });
    return reply.promise;
  };
  api.grants = read("account");
  api.identity = async () => {
    events.push("identity");
    return identity;
  };
  const agents = createAgentsService({
    origin: "https://test.invalid",
    api,
    clock: time.owner,
    onUnauthorized: () => {
      denied++;
    },
  });
  const account = agents.account(email)!;
  const personal = createPersonalSession(homeApi({ agents: read("home") }), {
    clock: time.owner,
  });
  await personal.refresh();
  let open = () => {},
    visible = () => {};
  const channel = createApplicationPersonalChannel({
    personal,
    agents,
    clock: time.owner,
    listenIdentity(fn) {
      fn({ account: email, revision: 0 });
      return () => {};
    },
    currentRoom: () => null,
    room: () => null,
    refreshRoom() {},
    url: () => "wss://test.invalid",
    visible: () => true,
    listenVisibility: () => () => {},
    connection(options) {
      open = () => options.onConnected?.();
      visible = () => options.onVisible();
      return { start() {}, restart() {}, dispose() {} };
    },
  });
  channel.start();
  return {
    agents,
    account,
    personal,
    calls,
    events,
    denied: () => denied,
    advance: time.advance,
    visible: async () => {
      visible();
      await flush();
    },
    open: async () => {
      open();
      await flush();
    },
    answer: async (i: number) => {
      calls[i]!.reply.resolve({ agents: [], last_used: i });
      await flush();
    },
    changeCookie() {
      identity = "other@test.com";
    },
    home: () => get(personal.state).agents?.last_used,
    grants: () => get(account.state).grants?.last_used,
    dispose() {
      channel.dispose();
      personal.dispose();
      agents.dispose();
    },
  };
}

test("the socket refreshes both grant stores with one new read and a later invalidation reads again", async () => {
  const h = await reconnectFixture();
  try {
    void h.account.refresh();
    await flush();
    await h.open();
    expect(h.events).toEqual(["account", "account"]);
    expect(h.calls[0]!.signal.aborted).toBe(true);
    await h.answer(0);
    expect(h.grants()).toBeUndefined();
    await h.answer(1);
    expect([h.home(), h.grants()]).toEqual([1, 1]);
    await h.open();
    h.personal.observe({ kind: "agents" });
    await h.answer(2);
    expect(h.home()).toBe(1);
    await h.answer(3);
    expect([h.home(), h.grants()]).toEqual([3, 2]);
  } finally {
    h.dispose();
  }
});

for (const cancel of ["home", "account", "identity"]) {
  test(`cancel ${cancel} during a shared grant read`, async () => {
    const h = await reconnectFixture();
    try {
      await h.open();
      expect(h.calls).toHaveLength(1);
      if (cancel === "identity") {
        h.personal.acceptIdentity("other@test.com", false);
        h.agents.identity("other@test.com");
      } else if (cancel === "home") h.personal.dispose();
      else h.agents.reset();
      expect(h.calls[0]!.signal.aborted).toBe(cancel === "identity");
      await h.answer(0);
      expect(h.home()).toBe(cancel === "account" ? 0 : undefined);
      expect(h.grants()).toBe(cancel === "home" ? 0 : undefined);
    } finally {
      h.dispose();
    }
  });
}

test("a shared 401 denies access and recovery gets its own read between identity proofs", async () => {
  const h = await reconnectFixture();
  try {
    await h.open();
    h.calls[0]!.reply.reject(new AgentsFailure("unauthenticated", 401));
    await flush();
    expect(h.denied()).toBe(1);
    expect(h.home()).toBeUndefined();
    await h.open();
    expect(h.events).toEqual(["account", "home", "identity", "account"]);
    h.changeCookie();
    await h.answer(2);
    expect(h.events.at(-1)).toBe("identity");
    expect(h.grants()).toBeUndefined();
    expect(h.account.current()).toBe(false);
  } finally {
    h.dispose();
  }
});

const firstGrant = {
  agents: [{ id: "new", client: "test", connected_at: 1 }],
  last_used: 999,
};
for (const reason of ["limit", "network"]) {
  test(`a visible Home read updates watched empty grants after the poll stops (${reason})`, async () => {
    const h = await reconnectFixture();
    try {
      h.account.watch();
      await flush();
      await h.answer(0);
      const polls = reason === "limit" ? 150 : 1;
      for (let i = 1; i <= polls; i++) {
        h.advance(4000);
        await flush();
        if (reason !== "limit") {
          h.calls[i]!.reply.reject(new TypeError("offline"));
          await flush();
        } else await h.answer(i);
      }
      h.advance(4000);
      await flush();
      expect(h.calls).toHaveLength(polls + 1);
      await h.visible();
      expect(h.calls).toHaveLength(polls + 2);
      expect(h.events.at(-1)).toBe("account");
      await h.answer(polls + 1);
      h.advance(4000);
      await flush();
      expect(h.calls).toHaveLength(polls + 2);
      await h.visible();
      expect(h.calls).toHaveLength(polls + 3);
      h.calls[polls + 2]!.reply.resolve(firstGrant);
      await flush();
      expect([h.home(), h.grants()]).toEqual([999, 999]);
      expect(get(h.account.state).readError).toBe("");
      h.advance(4000);
      await flush();
      expect(h.calls).toHaveLength(polls + 3);
    } finally {
      h.dispose();
    }
  });
}

test("visibility leaves a scheduled or pending grant poll alone", async () => {
  const h = await reconnectFixture();
  try {
    h.account.watch();
    await flush();
    await h.answer(0);
    h.advance(3999);
    await h.visible();
    await h.answer(1);
    expect(h.grants()).toBe(0);
    h.advance(1);
    await flush();
    await h.visible();
    await h.answer(3);
    expect(h.calls[2]!.signal.aborted).toBe(false);
    await h.answer(2);
    expect([h.home(), h.grants()]).toEqual([3, 2]);
    expect(h.events).toEqual(["account", "home", "account", "home"]);
  } finally {
    h.dispose();
  }
});

for (const guard of [
  "pending Home",
  "detached",
  "denied",
  "forbidden",
  "503",
]) {
  test(`visibility skips stalled grant recovery for ${guard}`, async () => {
    const h = await reconnectFixture();
    try {
      const stop = h.account.watch();
      await flush();
      await h.answer(0);
      h.advance(4000);
      await flush();
      h.calls[1]!.reply.reject(
        guard === "503"
          ? new AgentsFailure("offline", 503)
          : guard === "forbidden"
            ? new AgentsFailure("forbidden", 403)
            : new TypeError("offline"),
      );
      await flush();
      if (guard === "pending Home") void h.personal.refreshAgents();
      if (guard === "detached") stop();
      if (guard === "denied") h.account.deny();
      await h.visible();
      expect(h.events).toEqual(["account", "account", "home"]);
      h.calls[2]!.reply.resolve(firstGrant);
      await flush();
      if (guard === "pending Home") {
        h.calls[3]!.reply.resolve(firstGrant);
        await flush();
      }
      expect(h.grants()).toBe(guard === "denied" ? undefined : 0);
    } finally {
      h.dispose();
    }
  });
}

test("a newer failed account read fences a late visibility answer even when still eligible", async () => {
  const h = await reconnectFixture();
  try {
    h.account.watch();
    await flush();
    await h.answer(0);
    h.advance(4000);
    await flush();
    h.calls[1]!.reply.reject(new TypeError("offline"));
    await flush();
    await h.visible();
    void h.account.refresh(true);
    await flush();
    h.calls[3]!.reply.reject(new TypeError("offline"));
    await flush();
    h.calls[2]!.reply.resolve(firstGrant);
    await flush();
    expect([h.home(), h.grants()]).toEqual([999, 0]);
    expect(get(h.account.state).readError).toBe("read-failed");
  } finally {
    h.dispose();
  }
});
test("an invalidation during visibility rejects the old result and leaves the follow-up read to Home", async () => {
  const h = await reconnectFixture();
  try {
    h.account.watch();
    await flush();
    await h.answer(0);
    h.advance(4000);
    await flush();
    h.calls[1]!.reply.reject(new TypeError("offline"));
    await flush();
    await h.visible();
    h.personal.observe({ kind: "agents" });
    h.calls[2]!.reply.resolve(firstGrant);
    await flush();
    expect(h.home()).toBeUndefined();
    expect(h.grants()).toBe(0);
    expect(h.events).toEqual(["account", "account", "account", "home"]);
    h.calls[3]!.reply.resolve(firstGrant);
    await flush();
    expect([h.home(), h.grants()]).toEqual([999, 0]);
  } finally {
    h.dispose();
  }
});
