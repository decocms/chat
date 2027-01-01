// What the sessions of the login, the cloud agents and the welcome say at the moment that they call somebody: a request,
// a navigation, a timer, the owner of the account. Who is called reads the state at once, so it must be the new one by
// then, and not one turn later. The same steps, in the same order, passed when these sessions were Svelte stores.
//   bun test scripts/session-order.test.ts
import { expect, test } from "bun:test";
import type { AgentsApi } from "../web/features/agents/api";
import { AgentsFailure } from "../web/features/agents/api";
import type { AuthApi } from "../web/features/auth/api";
import { AuthFailure } from "../web/features/auth/api";
import {
  createAccessSession,
  createConsentSession,
  createLoginSession,
} from "../web/features/auth/session";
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
import type { TerminalRendererCallbacks } from "../web/features/sandboxes/terminalRenderer";
import type { Reading } from "../web/lib/cell.svelte";
import { createWelcomeSession } from "../web/features/welcome/session";

const now = <T>(state: Reading<T>) => state.peek();

const settle = async () => {
  for (let i = 0; i < 40; i++) await Promise.resolve();
};
/** A clock that moves only when a test says so. */
function stopped() {
  let id = 0;
  const due = new Map<number, { run: () => void; ms: number }>();
  return {
    now: () => 0,
    schedule(run: () => void, ms: number) {
      due.set(++id, { run, ms });
      return id;
    },
    cancel: (timer: unknown) => void due.delete(timer as number),
    /** Ends the waits of `ms`. */
    pass(ms: number) {
      for (const [timer, one] of [...due])
        if (one.ms === ms) {
          due.delete(timer);
          one.run();
        }
    },
  };
}
/** An answer that a test gives later. */
function answers<T>() {
  const open: { yes(value: T): void; no(error: unknown): void }[] = [];
  return {
    ask: () => new Promise<T>((yes, no) => void open.push({ yes, no })),
    yes: (value: T) => open.shift()!.yes(value),
    no: (error: unknown) => open.shift()!.no(error),
  };
}

test("login: loading before the request, its answer, and no second request", async () => {
  const log: unknown[] = [],
    reply = answers<{ error?: string }>();
  const session = createLoginSession(
    {
      login: () => {
        log.push(["request", now(session.state).loading]);
        return reply.ask();
      },
    } as unknown as AuthApi,
    "",
    stopped(),
  );
  void session.load();
  void session.load();
  log.push(["after load", now(session.state).loading]);
  reply.no(new AuthFailure("x", 500));
  await settle();
  log.push([now(session.state).loading, now(session.state).error !== ""]);
  void session.load();
  log.push(["again", now(session.state).error]);
  session.dispose();
  reply.yes({});
  await settle();
  log.push(["after dispose", now(session.state).loading]);
  expect(log).toEqual([
    ["request", true],
    ["after load", true],
    [false, true],
    ["request", true],
    ["again", ""],
    ["after dispose", true],
  ]);
});

test("access: the page asks by itself once, and the state is there when it navigates and when it waits", async () => {
  const log: unknown[] = [],
    clock = stopped(),
    access = answers<{ state: string }>(),
    asked = answers<void>();
  const view = () => {
    const { context, loading, busy } = now(session.state);
    return [context?.state ?? null, loading, busy];
  };
  const session = createAccessSession(
    {
      access: () => (log.push(["access", ...view()]), access.ask()),
      ask: () => (log.push(["ask", ...view()]), asked.ask()),
    } as unknown as AuthApi,
    "r",
    true,
    (url) => log.push([url, ...view()]),
    clock,
  );
  void session.load();
  access.yes({ state: "ask" });
  await settle();
  asked.no(new AuthFailure("x", 500));
  await settle();
  log.push(["refused", ...view()]);
  void session.load();
  access.yes({ state: "asked" });
  await settle();
  clock.pass(15_000);
  access.yes({ state: "member" });
  await settle();
  expect(log).toEqual([
    ["access", null, true, false],
    ["ask", "ask", false, true],
    ["refused", "ask", false, false],
    ["access", "ask", true, false],
    ["access", "asked", true, false],
    ["/b/r", "member", false, false],
  ]);
});

test("consent: a page that starts with a failure keeps it until you try again", async () => {
  const reply = answers<object>();
  const session = createConsentSession(
    { consent: reply.ask } as unknown as AuthApi,
    "",
    stopped(),
    true,
  );
  expect(now(session.state).error).toBe("consent-failed");
  void session.load();
  expect(now(session.state)).toMatchObject({ error: "", loading: true });
  reply.no(new AuthFailure("x", 401, "https://client.test/back"));
  await settle();
  expect(now(session.state)).toMatchObject({
    loading: false,
    signedOut: true,
    returnTo: "https://client.test/back",
  });
});

const card = (state: string, ready = true) =>
  ({
    id: "s1",
    name: "claude-1",
    vm_id: "vm1",
    state,
    ready,
  }) as unknown as SandboxCard;
function cloud() {
  const log: unknown[] = [],
    clock = stopped(),
    list = answers<object>(),
    write = answers<object>(),
    key = answers<object>();
  const view = () => {
    const { loading, phase, operation, data } = now(sandboxes.state);
    return [loading, phase, operation, data?.sandboxes[0]?.state ?? null];
  };
  const api = {
    sandboxes: () => (log.push(["list", ...view()]), list.ask()),
    power: () => (log.push(["power", ...view()]), write.ask()),
    saveKey: () => (log.push(["key", now(credentials.state).phase]), key.ask()),
  } as unknown as AgentsApi;
  const credentials = createSandboxCredentials("ana@x.test", api, {
    clock,
    onChanged() {
      log.push(["key changed", now(credentials.state).phase]);
      void sandboxes.refresh(true);
    },
    onUnauthorized: () =>
      log.push(["key denied", now(credentials.state).connected]),
  });
  const sandboxes = createSandboxSession("ana@x.test", "r", api, credentials, {
    clock,
    onChanged: () => log.push(["changed", ...view()]),
    onUnauthorized: () =>
      log.push(["denied", now(sandboxes.state).readError, ...view()]),
  });
  return { log, clock, list, write, key, api, credentials, sandboxes, view };
}
const room = (one: SandboxCard, connected = true) => ({
  connected,
  claude: true,
  sandboxes: [one],
});

test("a cloud agent: each request and each call of its owner sees the state of its step", async () => {
  const { log, clock, list, write, sandboxes, view } = cloud();
  sandboxes.visible(true);
  await settle();
  list.yes(room(card("paused")));
  await settle();
  log.push(["read", ...view()]);
  void sandboxes.power("s1", "start", sandboxIdentity(card("paused")));
  // The same tap two times.
  void sandboxes.power("s1", "start", sandboxIdentity(card("paused")));
  await settle();
  write.yes({ ok: true });
  await settle();
  list.yes(room(card("starting", false)));
  await settle();
  log.push(["starting", ...view()]);
  clock.pass(10_000);
  log.push(["no news", ...view()]);
  clock.pass(5000);
  await settle();
  list.yes(room(card("running")));
  await settle();
  log.push(["running", ...view()]);
  sandboxes.dispose();
  log.push(["gone", ...view()]);
  expect(log).toEqual([
    ["list", true, "idle", null, null],
    ["read", false, "idle", null, "paused"],
    ["power", false, "pending", "start", "paused"],
    ["changed", false, "pending", "start", "paused"],
    ["list", true, "pending", "start", "paused"],
    ["starting", false, "pending", "start", "starting"],
    ["no news", false, "unconfirmed", "start", "starting"],
    ["list", true, "unconfirmed", "start", "starting"],
    ["running", false, "idle", null, "running"],
    ["gone", false, "idle", null, null],
  ]);
});

test("the key of the cloud agents: saved only when a read says so, and no agent starts before", async () => {
  const { log, list, key, credentials, sandboxes } = cloud();
  sandboxes.visible(true);
  await settle();
  list.yes(room(card("paused"), false));
  await settle();
  log.length = 0;
  void credentials.write("key", "k");
  void sandboxes.power("s1", "start", sandboxIdentity(card("paused")));
  await settle();
  key.yes({ ok: true });
  await settle();
  log.push(["before the read", now(credentials.state).phase]);
  list.yes(room(card("paused")));
  await settle();
  const { phase, notice, connected } = now(credentials.state);
  log.push([phase, notice, connected]);
  // A read with the same answer changes nothing.
  const kept = now(credentials.state);
  credentials.sync(true, true);
  log.push(["same", now(credentials.state) === kept]);
  void credentials.write("key", "k");
  await settle();
  key.no(new AgentsFailure("unauthenticated", 401));
  await settle();
  log.push(["refused", now(credentials.state).phase]);
  expect(log).toEqual([
    ["key", "pending"],
    ["key changed", "pending"],
    ["list", true, "idle", null, "paused"],
    ["before the read", "pending"],
    ["idle", "saved", true],
    ["same", true],
    ["key", "pending"],
    // The account is out: nothing of it stays, and its owner hears it after that.
    ["key denied", null],
    ["refused", "idle"],
  ]);
});

test("the terminal: each callback of its socket and its screen sees the state of its step", async () => {
  const log: unknown[] = [],
    clock = stopped();
  let socket!: TerminalSocket,
    callbacks!: TerminalRendererCallbacks,
    allowed = true;
  const view = () => {
    const { open, generation, phase } = now(terminal.state);
    return [open, generation, phase];
  };
  const terminal = createTerminalSession(
    "ana@x.test",
    "r",
    {
      terminal: async () => {
        log.push(["address", ...view()]);
        return {
          url: "wss://api.freestyle.sh/v5/vms/vm1/pty?slug=claude&exec=x",
          token: "t",
        };
      },
    } as unknown as AgentsApi,
    {
      origin: "https://deco.chat",
      current: () => true,
      canOpen: () => allowed,
      clock,
      socket: () => {
        log.push(["socket", ...view()]);
        return (socket = {
          readyState: 1,
          send: (data: unknown) =>
            log.push([typeof data === "string" ? data : "bytes", ...view()]),
          close: () => log.push(["close", ...view()]),
        } as unknown as TerminalSocket);
      },
    },
  );
  const screen = async (given: TerminalRendererCallbacks) => {
    callbacks = given;
    log.push(["screen", ...view()]);
    return {
      cols: 80,
      rows: 24,
      input: (on: boolean) => log.push(["input", on, ...view()]),
      focus() {},
      write() {},
      dispose: () => log.push(["screen goes", ...view()]),
    } as never;
  };
  const say = (type: string) =>
    socket.onmessage!({ data: JSON.stringify({ type }) } as MessageEvent);
  terminal.open(card("running"));
  log.push(["opened", ...view()]);
  const mounted = terminal.mount(screen, 1);
  await mounted;
  socket.onopen!({} as Event);
  say("sessionInfo");
  callbacks.data("a");
  // Another terminal takes the place of this one. What is late for the first one is not for the second.
  const old = callbacks;
  terminal.open(card("running"));
  old.data("late");
  old.failed();
  log.push(["second", ...view()]);
  await terminal.mount(screen, 2);
  say("sessionInfo");
  say("exited");
  // It stays "exited" when the socket closes.
  const exited = now(terminal.state);
  socket.onclose!({} as CloseEvent);
  log.push(["same", now(terminal.state) === exited]);
  allowed = false;
  terminal.reconcile();
  log.push(["not yours", ...view()]);
  expect(log).toEqual([
    ["opened", true, 1, "loading"],
    ["screen", true, 1, "loading"],
    ["address", true, 1, "connecting"],
    ["socket", true, 1, "connecting"],
    ["input", true, true, 1, "connecting"],
    ['{"type":"resize","cols":80,"rows":24}', true, 1, "connecting"],
    ["bytes", true, 1, "connected"],
    ["close", true, 1, "connected"],
    ["screen goes", true, 1, "connected"],
    ["second", true, 2, "loading"],
    ["screen", true, 2, "loading"],
    ["address", true, 2, "connecting"],
    ["socket", true, 2, "connecting"],
    ["input", false, true, 2, "connected"],
    ["input", false, true, 2, "exited"],
    ["same", true],
    ["screen goes", true, 2, "exited"],
    ["not yours", false, 3, "idle"],
  ]);
});

test("the welcome: what you did is saved and drawn in the same step", () => {
  const log: unknown[] = [];
  const session = createWelcomeSession("ana@x.test", {
    getItem: () => null,
    removeItem() {},
    setItem(key, value) {
      const { pick, skipped } = now(session.state).progress;
      log.push([JSON.parse(value).pick === pick, skipped]);
    },
  });
  session.pick("claude-code" as never);
  const first = now(session.state).progress.pickedAt;
  session.pick("claude-code" as never);
  session.skip();
  log.push(now(session.state).progress.pickedAt === first);
  expect(log).toEqual([[true, false], [true, false], [true, true], true]);
});
