// The hub as the CLI's one way to deco.chat (cli/hubProxy.ts, docs/machine-hub.md "One way out"): what it forwards,
// what it keeps (tools/list), and how its own errors differ from deco.chat's answers.
import { expect, test } from "bun:test";
import { connectHubSocket, readHubSession } from "../cli/hubReconnect";
import { NEEDS_LOGIN } from "../cli/runnerExit";
import {
  forwardHeaders,
  hubProxy,
  toolsKey,
  TOOLS_TTL_MS,
} from "../cli/hubProxy";

const ORIGIN = "https://chat.test";
function fixture(
  opts: {
    session?: () => Promise<{ origin: string; access_token: string }>;
    fail?: boolean;
  } = {},
) {
  const calls: { url: string; init: RequestInit }[] = [];
  let t = 1_000;
  const proxy = hubProxy({
    session:
      opts.session ?? (async () => ({ origin: ORIGIN, access_token: "tok" })),
    machine: () => ({ "x-deco-chat-machine": "m_1" }),
    now: () => t,
    fetch: (async (url: string | URL, init: RequestInit) => {
      calls.push({ url: String(url), init });
      if (opts.fail) throw new Error("offline");
      const body = JSON.parse(String(init.body ?? "{}")) as {
        id?: number;
        method?: string;
      };
      if (init.method === "PUT") return new Response("ok", { status: 200 });
      return Response.json({
        jsonrpc: "2.0",
        id: body.id,
        result:
          body.method === "tools/list"
            ? { tools: [{ name: "post" }] }
            : { content: [] },
      });
    }) as typeof fetch,
  });
  return { proxy, calls, tick: (ms: number) => (t += ms) };
}
const req = (id: number, method: string) =>
  JSON.stringify({ jsonrpc: "2.0", id, method, params: {} });

test("forwardHeaders: the caller's MCP session and x-deco-chat-*, never the hub token or the machine", () => {
  expect(
    forwardHeaders({
      "mcp-session-id": "s_1",
      "x-deco-chat-agent": "a:b",
      "x-deco-chat-hub": "secret",
      "x-deco-chat-machine": "m_evil",
      "x-deco-chat-machine-name": "evil",
      authorization: "Bearer stolen",
      host: "127.0.0.1:1",
    }),
  ).toEqual({ "mcp-session-id": "s_1", "x-deco-chat-agent": "a:b" });
});

test("mcp: the hub's session and machine go with the caller's headers; the caller's authorization never does", async () => {
  const f = fixture();
  const a = await f.proxy.mcp(req(1, "tools/call"), {
    "mcp-session-id": "s_1",
    authorization: "Bearer other",
  });
  expect(a.upstream).toBe(true);
  expect(f.calls[0].url).toBe(`${ORIGIN}/mcp`);
  expect(f.calls[0].init.headers).toMatchObject({
    authorization: "Bearer tok",
    "x-deco-chat-machine": "m_1",
    "mcp-session-id": "s_1",
  });
});

test("tools/list: one request to deco.chat per caller identity for TOOLS_TTL_MS, answered under each request's id", async () => {
  const f = fixture();
  const h = { "mcp-session-id": "s_1", "x-deco-chat-context": "1/2" };
  await f.proxy.mcp(req(1, "tools/list"), h);
  const again = await f.proxy.mcp(req(7, "tools/list"), {
    ...h,
    "x-deco-chat-context": "5/9",
  });
  expect(f.calls).toHaveLength(1);
  expect(JSON.parse(again.body)).toEqual({
    jsonrpc: "2.0",
    id: 7,
    result: { tools: [{ name: "post" }] },
  });
  // Another agent: its own list.
  await f.proxy.mcp(req(2, "tools/list"), { "mcp-session-id": "s_2" });
  expect(f.calls).toHaveLength(2);
  f.tick(TOOLS_TTL_MS);
  await f.proxy.mcp(req(3, "tools/list"), h);
  expect(f.calls).toHaveLength(3);
  // tools/call is never kept.
  await f.proxy.mcp(req(4, "tools/call"), h);
  await f.proxy.mcp(req(5, "tools/call"), h);
  expect(f.calls).toHaveLength(5);
  expect(toolsKey({ a: "1", "x-deco-chat-usage": "x" })).toBe(
    toolsKey({ a: "1" }),
  );
});

test("the hub's own errors: no session is login with its message, deco.chat unreachable is transient", async () => {
  const none = fixture({
    session: async () => {
      throw new Error(
        "Not logged in. Ask your human to run, in their own terminal: deco-chat login",
      );
    },
  });
  const a = await none.proxy.mcp(req(1, "tools/call"), {});
  expect(a).toMatchObject({ upstream: false, error: "login", status: 502 });
  expect(JSON.parse(a.body).error).toContain("Not logged in");
  const off = fixture({ fail: true });
  expect(await off.proxy.mcp(req(1, "tools/call"), {})).toMatchObject({
    upstream: false,
    error: "transient",
    status: 503,
  });
  expect(await off.proxy.mcp("{nope", {})).toMatchObject({
    error: "fatal",
    status: 400,
  });
});

test("a session refresh that is only for a moment is transient: a listen waits instead of exiting 75 (Dex, Dec 2026)", async () => {
  // The CLI's session() in the hub: die(…, 75) throws { code: 75 } (no network during a dark wake, the session locked
  // by another process, a 5xx of /oauth/token); a system error carries a string code (getaddrinfo ENOTFOUND).
  for (const err of [
    Object.assign(new Error("deco.chat unreachable: getaddrinfo ENOTFOUND chat.test"), { code: 75 }),
    Object.assign(new Error("deco.chat session is locked by another process"), { code: 75 }),
    Object.assign(new Error("getaddrinfo ENOTFOUND chat.test"), { code: "ENOTFOUND" }),
  ]) {
    const f = fixture({
      session: async () => {
        throw err;
      },
    });
    const a = await f.proxy.mcp(req(1, "tools/call"), {});
    expect(a).toMatchObject({ upstream: false, error: "transient", status: 503 });
    expect(JSON.parse(a.body).error).toBe(err.message);
    expect(
      await f.proxy.put(`${ORIGIN}/api/upload/x`, "text/plain", new Uint8Array([1])),
    ).toMatchObject({ error: "transient", status: 503 });
    expect(f.calls).toHaveLength(0);
  }
  // A login a person must redo is "login": the CLI exits NEEDS_LOGIN, not 75 (watch restarted 75 at once).
  const refused = fixture({
    session: async () => {
      throw Object.assign(new Error("Could not refresh the session."), { code: 1 });
    },
  });
  expect(await refused.proxy.mcp(req(1, "tools/call"), {})).toMatchObject({ error: "login", status: 502 });
});

test("put: only a one-time URL on the session's deco.chat", async () => {
  const f = fixture();
  expect(
    await f.proxy.put(
      `${ORIGIN}/api/upload/abc`,
      "image/png",
      new Uint8Array([1]),
    ),
  ).toMatchObject({ status: 200, upstream: true });
  expect(
    await f.proxy.put("https://evil.test/x", "image/png", new Uint8Array([1])),
  ).toMatchObject({ status: 400, error: "fatal" });
  expect(f.calls).toHaveLength(1);
});

function socketFixture(code = NEEDS_LOGIN) {
  let attempts = 0,
    retries = 0,
    inode = 1,
    failure = "";
  const timers: (() => void)[] = [];
  return {
    start: (during?: () => void) =>
      connectHubSocket(
        async () => {
          if (++attempts === 1) {
            during?.();
            throw Object.assign(new Error("synthetic"), { code });
          }
        },
        () => {
          if (failure)
            throw Object.assign(new Error("stat"), { code: failure });
          return { ino: inode, mtimeMs: 100, ctimeMs: 100 };
        },
        () => {
          retries++;
        },
        (callback, ms) => {
          expect(ms).toBe(15_000);
          timers.push(callback);
        },
      ),
    tick() {
      expect(timers).toHaveLength(1);
      timers.shift()!();
    },
    statError(code: string) {
      failure = code;
    },
    login() {
      failure = "";
      inode++;
    },
    counts: () => [attempts, retries, timers.length],
  };
}
test("the hub socket waits locally after a refused session, then resumes once after login", async () => {
  const h = socketFixture();
  await h.start();
  for (let i = 0; i < 12; i++) h.tick();
  expect(h.counts()).toEqual([1, 0, 1]);
  h.login();
  h.tick();
  expect(h.counts()).toEqual([2, 0, 0]);
});
test("login during a refused socket refresh is not missed even with the same modification time", async () => {
  const h = socketFixture();
  await h.start(h.login);
  h.tick();
  expect(h.counts()).toEqual([2, 0, 0]);
});
test("the hub socket distinguishes an absent session from transient stat failures", async () => {
  const h = socketFixture();
  h.statError("ENOENT");
  await h.start();
  h.tick();
  h.statError("EIO");
  h.tick();
  expect(h.counts()).toEqual([1, 0, 1]);
  h.login();
  h.tick();
  expect(h.counts()).toEqual([2, 0, 0]);
  const unknown = socketFixture();
  unknown.statError("EIO");
  await unknown.start();
  unknown.tick();
  expect(unknown.counts()).toEqual([1, 0, 1]);
  unknown.statError("");
  unknown.tick();
  expect(unknown.counts()).toEqual([2, 0, 0]);
});
test("a transient socket failure still uses the existing reconnect backoff", async () => {
  const h = socketFixture(75);
  await h.start();
  expect(h.counts()).toEqual([1, 1, 0]);
});
test("a missed file change or persistent stat error still allows a 15-minute recovery attempt", async () => {
  for (const failure of ["", "EIO"]) {
    const h = socketFixture();
    h.statError(failure);
    await h.start();
    for (let i = 0; i < 59; i++) h.tick();
    expect(h.counts()).toEqual([1, 0, 1]);
    h.tick();
    expect(h.counts()).toEqual([2, 0, 0]);
  }
});

test("a transient initial read of an unchanged session retries before the login wait", async () => {
  let reads = 0,
    attempts = 0,
    retries = 0;
  const timers: Array<() => void> = [];
  const start = () =>
    connectHubSocket(
      async () => {
        const record = readHubSession(() => {
          if (++reads === 1)
            throw Object.assign(new Error("read"), { code: "EIO" });
          return "{}";
        });
        if (!record)
          throw Object.assign(new Error("login"), { code: NEEDS_LOGIN });
        attempts++;
      },
      () => ({ ino: 1, mtimeMs: 100, ctimeMs: 100 }),
      () => {
        retries++;
      },
      (fn) => {
        timers.push(fn);
      },
    );
  await start();
  expect([reads, retries, timers.length]).toEqual([1, 1, 0]);
  await start();
  expect([reads, attempts, retries, timers.length]).toEqual([2, 1, 1, 0]);
});

test("the socket retries a missing file once it appears, even if the stat before the read saw it", async () => {
  let reads = 0;
  const timers: Array<() => void> = [];
  await connectHubSocket(
    async () => {
      readHubSession(() => {
        if (++reads === 1)
          throw Object.assign(new Error("absent"), { code: "ENOENT" });
        return "{}";
      });
    },
    () => ({ ino: 1, mtimeMs: 100, ctimeMs: 100 }),
    () => {
      throw new Error("missing file should wait for login");
    },
    (fn) => {
      timers.push(fn);
    },
  );
  expect(reads).toBe(1);
  timers.shift()!();
  expect(reads).toBe(2);
  expect(timers).toHaveLength(0);
  expect(readHubSession(() => "{")).toBeNull();
});
