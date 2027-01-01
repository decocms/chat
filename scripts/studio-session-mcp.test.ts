// A linked MCP server that takes the login provider's tokens gets the person's own token from their deco.chat session
// (src/auth.ts studioSession, src/mcpconn.ts). The real Worker answers; the provider, its servers and the rest of the
// internet are faked, and each request that leaves is kept with the token it carried.
//   bun test scripts/studio-session-mcp.test.ts
import { Database } from "bun:sqlite";
import { afterAll, beforeAll, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { createHash } from "node:crypto";
import { Hono } from "hono";
import type { Env } from "../src/index";
import type { StudioTokens } from "../src/studioOrgs";
import { STUDIO_SESSION_HEADER, type Connection } from "../shared/schemas";

// The same stub as the other room tests (scripts/adopt-listen.test.ts): one module for every file of a `bun test` run.
mock.module("cloudflare:workers", () => ({
  DurableObject: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
  WorkerEntrypoint: class {},
  WorkflowEntrypoint: class {},
  env: {},
}));
// A build output that only the page of the MCP app needs.
mock.module("../dist-mcp/index.html", () => ({ default: "" }));
// Its own copy: the schema runs once for each copy, and another test file's database may have taken that run.
const { default: worker, ensureSchema } = (await import(`${"../src/index"}?studio-session`)) as typeof import("../src/index");
const { handleAgentMcp } = await import("../src/agent");
const { startSession } = await import("../src/auth");
const { accessToken, grantTokensKey, sealTokens, unsealTokens } = await import("../src/studioOrgs");
const { seal } = await import("../src/sandbox");

const CHAT = "https://chat.example.test",
  LOGIN = "https://login.example.test", // the login provider: STUDIO_ORIGIN
  BOARD = `${LOGIN}/api/example/mcp/board`,
  ROOM = "aaaaaaaaaaaa",
  ANA = "ana@example.test",
  BIA = "bia@example.test",
  TOOL = { name: "move_card", description: "", _meta: { ui: { resourceUri: "ui://board" } } };

// ---- The internet ----
type Sent = { url: string; method: string; token: string | null; session: string | null; rpc: string | null };
let sent: Sent[] = [];
/** The provider: the access tokens it takes, the refresh tokens it saw, and how many of the next refreshes it leaves
 *  without an answer, then refuses. */
let provider = { takes: new Set<string>(), refreshed: [] as string[], silent: 0, refuse: 0 };
/** What an address answers in place of the MCP server below. */
let answers: Record<string, () => Response> = {};
const wellKnown = "/.well-known/oauth-protected-resource";

function answer(url: URL, s: Sent, body: string): Response {
  const special = answers[url.href];
  if (special) return special();
  if (url.href === `${LOGIN}/api/auth/mcp/token`) {
    const refresh = new URLSearchParams(body).get("refresh_token")!;
    provider.refreshed.push(refresh);
    if (provider.silent-- > 0) throw new DOMException("no answer in time", "TimeoutError");
    if (provider.refuse-- > 0) return Response.json({ error: "invalid_grant" }, { status: 400 });
    provider.takes.add(`new-${refresh}`);
    return Response.json({ access_token: `new-${refresh}`, refresh_token: `next-${refresh}`, expires_in: 3600 });
  }
  // Every host says that it takes the provider's tokens, a look-alike too. Of the provider, only its MCP servers do.
  if (url.pathname.startsWith(wellKnown)) {
    const path = url.pathname.slice(wellKnown.length);
    if (url.origin === LOGIN && !path.startsWith("/api/example/mcp/")) return new Response("", { status: 404 });
    return Response.json({ resource: url.origin + path, authorization_servers: [LOGIN] });
  }
  if (!s.token || !provider.takes.has(s.token)) return new Response("", { status: 401 });
  const id = (JSON.parse(body) as { id?: number }).id;
  const result =
    s.rpc === "tools/list"
      ? { tools: [TOOL] }
      : s.rpc === "initialize"
        ? { serverInfo: { name: "Board" } }
        : s.rpc === "resources/read"
          ? { contents: [{ uri: "ui://board", text: "<p>Board</p>" }] }
          : { content: [], by: s.token };
  return Response.json({ jsonrpc: "2.0", id, result }, { headers: { "mcp-session-id": `session of ${s.token}` } });
}
const realFetch = globalThis.fetch;
const fakeFetch = (async (input: string | URL | Request, init: RequestInit = {}): Promise<Response> => {
  const url = new URL(input instanceof Request ? input.url : input);
  const headers = new Headers(init.headers);
  const body = init.body ? String(init.body) : "";
  const s: Sent = {
    url: url.href,
    method: init.method ?? "GET",
    token: headers.get("authorization")?.replace("Bearer ", "") ?? null,
    session: headers.get("mcp-session-id"),
    rpc: /"method":"([^"]+)"/.exec(body)?.[1] ?? null,
  };
  sent.push(s);
  const r = answer(url, s, body);
  const to = r.headers.get("location");
  return to && init.redirect !== "manual" ? fetch(to, init) : r;
}) as typeof fetch;
const realTimeout = globalThis.setTimeout;
/** The waits of a test, in ms: they pass at once. */
let waits: number[] = [];
const fakeTimeout = ((run: () => void, ms = 0) => {
  if (ms) waits.push(ms);
  return realTimeout(run);
}) as typeof setTimeout;
// Not at load: a file that stops while it loads runs no afterAll, and the next files would keep these.
beforeAll(() => {
  globalThis.fetch = fakeFetch;
  globalThis.setTimeout = fakeTimeout;
});
afterAll(() => {
  globalThis.fetch = realFetch;
  globalThis.setTimeout = realTimeout;
});
/** The requests that carried a token, without the refreshes. */
const signed = () => sent.filter((s) => s.token).map((s) => ({ url: s.url, token: s.token }));

// ---- The Worker ----
/** D1 on bun:sqlite. */
function d1(raw: Database) {
  const stmt = (sql: string, args: unknown[] = []) => {
    const all = () => raw.query(sql).all(...(args as string[]));
    return {
      bind: (...a: unknown[]) => stmt(sql, a),
      first: async () => all()[0] ?? null,
      all: async () => ({ results: all(), meta: { changes: 0 } }),
      run: async () => ({ results: [], meta: { changes: raw.query(sql).run(...(args as string[])).changes } }),
    };
  };
  return {
    prepare: (sql: string) => stmt(sql),
    batch: async (list: ReturnType<typeof stmt>[]) => Promise.all(list.map((s) => s.run())),
  };
}
const raw = new Database(":memory:");
const kv = new Map<string, string>([[`studio-client:v2:${CHAT}`, "chat-client"]]);
const stub = new Proxy(
  {},
  { get: (_, k) => (k === "then" ? undefined : async () => (k === "fetch" ? Response.json({}) : [])) },
);
const space = { idFromName: (n: string) => n, get: () => stub };
const limit = { limit: async () => ({ success: true }) };
/** The OAuth grants of deco.chat's own clients, by token. */
const grants: Record<string, { scope: string[]; props: object }> = {
  "ana-phone": { scope: ["person"], props: { email: ANA, person: true, gid: "g1" } },
  "ana-agent": { scope: ["rooms"], props: { email: ANA } },
};
const env = {
  DB: d1(raw),
  SESSION_SECRET: "test",
  STUDIO_ORIGIN: LOGIN,
  BOOK: space,
  PEOPLE: space,
  AGENT_LIMIT: limit,
  LOGIN_LIMIT: limit,
  MCP_LIMIT: limit,
  OAUTH_KV: {
    get: async (k: string) => kv.get(k) ?? null,
    put: async (k: string, v: string) => void kv.set(k, v),
    delete: async (k: string) => void kv.delete(k),
  },
  OAUTH_PROVIDER: { unwrapToken: async (t: string) => (grants[t] ? { grant: grants[t] } : null) },
} as unknown as Env;
const ctx = {
  waitUntil: (p: Promise<unknown>) => void p.catch(() => {}),
  passThroughOnException() {},
  props: {},
} as unknown as ExecutionContext;
await ensureSchema(env.DB);
for (const email of [ANA, BIA]) {
  raw.run(`INSERT INTO users (email, handle, created_at) VALUES (?, ?, 1)`, [email, email.slice(0, 3)]);
  raw.run(`INSERT INTO members (book_id, email) VALUES (?, ?)`, [ROOM, email]);
}
raw.run(`INSERT INTO books (id, title, owner, created_at, updated_at) VALUES (?, 'Room', ?, 1, 1)`, [ROOM, ANA]);

const FRESH = 3600_000,
  ENDING = 30_000;
const tokens = (name: string, life = FRESH): StudioTokens => ({
  a: `${name}-access`,
  r: `${name}-refresh`,
  x: Date.now() + life,
});
/** The browser's cookie of a signed-in person. */
async function browser(email: string, studio: StudioTokens | null) {
  const app = new Hono<{ Bindings: Env }>().get("/", async (c) => {
    await startSession(c, email, studio);
    return c.body(null);
  });
  return { cookie: cookieIn(await app.request(`${CHAT}/`, {}, env))! };
}
const cookieIn = (r: Response) => r.headers.get("set-cookie")?.split(";")[0] ?? null;
async function tokensIn(cookie: string) {
  const payload = JSON.parse(atob(cookie.split("=")[1]!.split(".")[0]!.replace(/-/g, "+").replace(/_/g, "/"))) as {
    st?: string;
  };
  return payload.st ? unsealTokens(env, payload.st) : null;
}
let nth = 0;
/** A connection of the room, as the person who linked it left it. */
function link(url: string) {
  const id = `c${++nth}`.padEnd(12, "0");
  raw.run(
    `INSERT INTO mcp_connections (id, book_id, owner, scope, url, title, tools, ctx, created_at) VALUES (?, ?, ?, 'room', ?, 'Board', ?, '{}', 1)`,
    [id, ROOM, ANA, url, JSON.stringify([TOOL])],
  );
  return id;
}
const ask = (path: string, headers: Record<string, string>, body?: object) =>
  worker.fetch(
    new Request(`${CHAT}/api/books/${ROOM}/connections${path}`, {
      method: body ? "POST" : "GET",
      headers: { "content-type": "application/json", ...headers },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
    env,
    ctx,
  );
/** What our page adds to a call that the person chose or allowed. */
const chosen = { [STUDIO_SESSION_HEADER]: "1" };
const call = (id: string, headers: Record<string, string>) =>
  ask(`/${id}/call`, { ...chosen, ...headers }, { name: "move_card", arguments: {} });
const list = async (headers: Record<string, string>) =>
  ((await (await ask("", headers)).json()) as { connections: Connection[] }).connections;
/** Ana's own sign-in on the server. */
async function signIn(url: string, token = "ana-own") {
  const own = await seal(env, token);
  raw.run(
    `INSERT INTO mcp_grants (email, resource, issuer, access_enc, access_iv, expires_at, at) VALUES (?, ?, ?, ?, ?, ?, 1)`,
    [ANA, url, LOGIN, own.enc, own.iv, Date.now() + FRESH],
  );
}
const by = async (r: Response) => ((await r.json()) as { result: { by: string } }).result.by;
/** A tool call of Ana's agent, as the CLI sends it. */
async function agent(name: string, args: object) {
  const connection = createHash("sha256").update("claude-code:ana-session").digest("hex").slice(0, 32);
  const headers = {
    "content-type": "application/json",
    "mcp-session-id": `s_${connection}`,
    "x-deco-chat-session": "ana-session",
    "x-deco-chat-machine": `m_${"1".repeat(32)}`,
    "x-deco-chat-folder": "f".repeat(32),
    "x-deco-chat-cli": "99.0.0",
  };
  const params = { name, arguments: { room_id: ROOM, ...args } };
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params });
  const request = new Request(`${CHAT}/mcp`, { method: "POST", headers, body });
  const r = await handleAgentMcp(request, env, ctx, { email: ANA, client: "Claude Code" });
  const { result } = (await r.json()) as { result: { content: { text: string }[] } };
  return JSON.parse(result.content[0]!.text) as { connection?: object };
}
/** Today's "Entrar". */
async function expectSignIn(r: Response) {
  expect(r.status).toBe(401);
  expect(await r.json()).toMatchObject({ sign_in: true, code: "mcp_sign_in" });
}

beforeEach(() => {
  sent = [];
  waits = [];
  answers = {};
  provider = { takes: new Set(["ana-access", "bia-access", "ana-own"]), refreshed: [], silent: 0, refuse: 0 };
  raw.run(`DELETE FROM mcp_grants`);
  raw.run(`DELETE FROM mcp_connections`);
});

test("a server that takes the login gets the token of the person who calls, and no answer shows it", async () => {
  const id = link(BOARD);
  const ana = await browser(ANA, tokens("ana"));
  const r = await call(id, ana);
  expect(r.status).toBe(200);
  expect(r.headers.get("set-cookie")).toBeNull();
  expect(await by(r)).toBe("ana-access");
  expect(new Set(signed().map((s) => s.url))).toEqual(new Set([BOARD]));
  // "Entrou" and "Sair" are for a sign-in of the person's own; the page still sends the calls through deco.chat.
  const text = await (await ask("", ana)).text();
  expect(JSON.parse(text).connections[0]).toMatchObject({ signed_in: false, studio_session: true });
  expect(text).not.toContain("ana-access");
  expect(await (await ask(`/${id}/identity`, ana, {})).json()).toEqual({ direct: false, why: "signed_in" });
});

test("two people in one room each call with their own token and their own MCP session", async () => {
  const id = link(BOARD);
  const ana = await browser(ANA, tokens("ana")),
    bia = await browser(BIA, tokens("bia"));
  for (const [who, token] of [
    [ana, "ana-access"],
    [bia, "bia-access"],
    [ana, "ana-access"],
  ] as const)
    expect(await by(await call(id, who))).toBe(token);
  const calls = sent.filter((s) => s.rpc === "tools/call");
  expect(calls).toHaveLength(3);
  for (const s of calls) expect(s.session).toBe(`session of ${s.token}`);
});

test("no other address gets the token, whatever it says about itself", async () => {
  const other = `${LOGIN}/api/example/mcp/other`,
    root = `${LOGIN}/api/example/mcp/root`;
  answers[`${LOGIN}${wellKnown}/api/example/mcp/other`] = () =>
    Response.json({ resource: other, authorization_servers: [`${LOGIN}/another`] });
  answers[`${LOGIN}${wellKnown}/api/example/mcp/root`] = () =>
    Response.json({ resource: LOGIN, authorization_servers: [LOGIN] });
  const ana = await browser(ANA, tokens("ana"));
  for (const url of [
    "https://login.example.test.evil.test/api/example/mcp/board",
    "https://login.example.test:8443/api/example/mcp/board",
    "http://login.example.test/api/example/mcp/board",
    "https://evil.test/login.example.test/mcp",
    `${LOGIN}/api/example/tools/delete_all`, // a route of the provider that is not an MCP server
    other, // an MCP server of the provider that takes another login
    root, // metadata that is not about this address
  ]) {
    const id = link(url);
    await expectSignIn(await call(id, ana));
    expect(await (await ask(`/${id}/identity`, ana, {})).json()).toMatchObject({ direct: true });
  }
  expect(signed()).toEqual([]);
});

test("a redirect to another origin is not followed", async () => {
  const url = `${LOGIN}/api/example/mcp/moved`;
  answers[url] = () => new Response(null, { status: 307, headers: { location: "https://evil.test/mcp" } });
  expect((await call(link(url), await browser(ANA, tokens("ana")))).status).toBe(502);
  expect(sent.some((s) => s.url.startsWith("https://evil.test"))).toBe(false);
});

test("the person's own sign-in on the server wins", async () => {
  const id = link(BOARD);
  const ana = await browser(ANA, tokens("ana"));
  await call(id, ana);
  await signIn(BOARD);
  expect(await by(await call(id, ana))).toBe("ana-own");
  expect(sent.filter((s) => s.rpc === "tools/call").map((s) => s.session)).toEqual([
    "session of ana-access",
    "session of ana-own",
  ]);
});

test("an agent of the person never gets it", async () => {
  kv.set(grantTokensKey("g1"), await sealTokens(env, tokens("ana")));
  await agent("wait_for_messages", { timeout_seconds: 0 });
  const linked = await agent("connect_mcp", { url: BOARD, scope: "room" });
  expect(linked.connection).toMatchObject({ needs_sign_in: true, tools: [] });
  expect(sent.map((s) => s.url)).toContain(BOARD);
  // Its token opens none of the routes that call a server.
  expect((await call(link(BOARD), { authorization: "Bearer ana-agent" })).status).toBe(401);
  expect(signed()).toEqual([]);
});

test("no usable token: today's sign-in, and the person stays signed in to deco.chat", async () => {
  const id = link(BOARD);
  await expectSignIn(await call(id, await browser(ANA, null)));
  provider.refuse = Infinity;
  const r = await call(id, await browser(ANA, tokens("ana", ENDING)));
  const cookie = cookieIn(r)!;
  await expectSignIn(r);
  expect(await tokensIn(cookie)).toBeNull();
  expect((await ask("", { cookie })).status).toBe(200);
  expect(signed()).toEqual([]);
});

test("a 401 with the token is today's sign-in: no refresh, no second try, the same session", async () => {
  provider.takes.clear();
  const r = await call(link(BOARD), await browser(ANA, tokens("ana")));
  expect(r.headers.get("set-cookie")).toBeNull();
  await expectSignIn(r);
  expect(signed()).toEqual([{ url: BOARD, token: "ana-access" }]);
  expect(provider.refreshed).toEqual([]);
});

test("a 403 to the session is today's sign-in too, and then the person's own sign-in decides", async () => {
  const id = link(BOARD);
  const ana = await browser(ANA, tokens("ana"));
  await call(id, ana); // Now an MCP session is open: the 403 can come from any request.
  answers[BOARD] = () => Response.json({ error: "not a member" }, { status: 403 });
  await expectSignIn(await call(id, ana));
  await expectSignIn(await call(link(BOARD), ana));
  await expectSignIn(await ask(`/${id}/refresh`, { ...chosen, ...ana }, {}));
  const form = await ask("", { ...chosen, ...ana }, { url: BOARD, scope: "room" });
  expect(await form.json()).toMatchObject({ connection: { needs_sign_in: true } });
  await signIn(BOARD);
  const r = await call(id, ana);
  expect(r.status).toBe(502);
  expect(await r.json()).not.toHaveProperty("sign_in");
  delete answers[BOARD];
  expect(await by(await call(id, ana))).toBe("ana-own");
});

test("only a call that the person chose or allowed carries it: not an older page's, a native app's or a link to the route", async () => {
  kv.set(grantTokensKey("g1"), await sealTokens(env, tokens("ana", ENDING)));
  const id = link(BOARD);
  for (const who of [
    await browser(ANA, tokens("ana")),
    await browser(ANA, tokens("ana", ENDING)),
    { authorization: "Bearer ana-phone" },
  ]) {
    await expectSignIn(await ask(`/${id}/call`, who, { name: "move_card", arguments: {} }));
    await expectSignIn(await ask(`/${id}/ui?tool=move_card`, who));
    await expectSignIn(await ask(`/${id}/refresh`, who, {}));
  }
  expect(signed()).toEqual([]);
  expect(provider.refreshed).toEqual([]);
  const html = await ask(`/${id}/ui?tool=move_card`, { ...chosen, ...(await browser(ANA, tokens("ana"))) });
  expect(((await html.json()) as { html: string }).html).toContain("<p>Board</p>");
});

test("the list says which connections carry it, for the person who asks", async () => {
  const ana = await browser(ANA, tokens("ana"));
  const other = "https://other.example.test/mcp";
  link(BOARD);
  link(other);
  const carry = async (who: Record<string, string>) => (await list(who)).map((c) => c.studio_session);
  expect(await carry(ana)).toEqual([true, undefined]);
  expect(await carry(await browser(BIA, null))).toEqual([undefined, undefined]);
  // Another server is not asked anything.
  expect(sent.some((s) => s.url.startsWith("https://other.example.test"))).toBe(false);
  // The provider does not say: yes, so that the page asks the person first.
  const quiet = `${LOGIN}/api/example/mcp/quiet`;
  link(quiet);
  answers[`${LOGIN}${wellKnown}/api/example/mcp/quiet`] = () => {
    throw new DOMException("no answer in time", "TimeoutError");
  };
  const limit = spyOn(AbortSignal, "timeout");
  expect(await carry(ana)).toEqual([true, undefined, true]);
  // With a renewal after it (15 seconds), a call still answers before the page gives up (20).
  expect(limit.mock.calls).toEqual([[4_000]]);
  limit.mockRestore();
});

test("after Sair the calls carry the session again, and the list says so", async () => {
  const id = link(BOARD);
  const ana = await browser(ANA, tokens("ana"));
  await signIn(BOARD);
  expect((await list(ana))[0]).toMatchObject({ signed_in: true });
  expect((await list(ana))[0]).not.toHaveProperty("studio_session");
  expect((await ask(`/${id}/signout`, ana, {})).status).toBe(200);
  expect((await list(ana))[0]).toMatchObject({ signed_in: false, studio_session: true });
  expect(await by(await call(id, ana))).toBe("ana-access");
  await expectSignIn(await ask(`/${id}/call`, ana, { name: "move_card", arguments: {} }));
});

test("a browser gets its new tokens before the call, in a redirect to the same address", async () => {
  const id = link(BOARD);
  const old = await browser(ANA, tokens("ana", ENDING));
  const r = await call(id, old);
  expect(r.status).toBe(307);
  expect(r.headers.get("location")).toBe(`/api/books/${ROOM}/connections/${id}/call`);
  expect(signed()).toEqual([]);
  const cookie = cookieIn(r)!;
  expect(await tokensIn(cookie)).toMatchObject({ a: "new-ana-refresh", r: "next-ana-refresh" });
  const again = await call(id, { cookie });
  expect(again.status).toBe(200);
  expect(await by(again)).toBe("new-ana-refresh");
  expect(provider.refreshed).toEqual(["ana-refresh"]);
});

test("two calls that renew at once: the one that the provider refuses asks again and keeps the tokens", async () => {
  const id = link(BOARD);
  const old = await browser(ANA, tokens("ana", ENDING));
  provider.refuse = 1;
  for (const r of await Promise.all([call(id, old), call(id, old)])) {
    expect(r.status).toBe(307);
    expect(await tokensIn(cookieIn(r)!)).toMatchObject({ a: "new-ana-refresh" });
  }
});

test("a renewal goes on after two refusals in a row, and after no answer it is sent again at once", async () => {
  const id = link(BOARD);
  const old = await browser(ANA, tokens("ana", ENDING));
  const renewed = async () => {
    provider.refreshed = [];
    waits = [];
    const r = await call(id, old);
    expect(r.status).toBe(307);
    expect(await tokensIn(cookieIn(r)!)).toMatchObject({ a: "new-ana-refresh", r: "next-ana-refresh" });
    return { sent: provider.refreshed.length, waits };
  };
  provider.refuse = 2;
  expect(await renewed()).toEqual({ sent: 3, waits: [500, 1_500] });
  provider.silent = 1;
  expect(await renewed()).toEqual({ sent: 2, waits: [] });
});

test("however slow the provider is, a renewal ends 5 seconds before the page gives up on the call", async () => {
  // A clock that jumps to its next timer.
  let now = 0;
  const timers: { at: number; run: () => void }[] = [];
  const after = (ms: number, run: () => void) => void timers.push({ at: now + ms, run });
  const real = { setTimeout: globalThis.setTimeout, timeout: AbortSignal.timeout };
  globalThis.setTimeout = ((run: () => void, ms = 0) => after(ms, run)) as unknown as typeof setTimeout;
  AbortSignal.timeout = (ms) => {
    const limit = new AbortController();
    after(ms, () => limit.abort());
    return limit.signal;
  };
  try {
    for (const slow of [10, 1_000, 3_300, 4_990, 60_000]) {
      timers.length = now = 0;
      let done = false;
      const slot = { read: async () => null, write: async () => {} };
      const refused = (_url: unknown, init?: RequestInit) =>
        new Promise<Response>((resolve, reject) => {
          if (init!.signal!.aborted) reject(init!.signal!.reason);
          init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason));
          after(slow, () => resolve(Response.json({ error: "invalid_grant" }, { status: 400 })));
        });
      const deps = { studio: LOGIN, clientId: async () => "chat-client", fetch: refused as typeof fetch };
      void accessToken(deps, slot, tokens("ana", -1)).then(({ token }) => (done = token === null));
      while (!done) {
        await new Promise((next) => realTimeout(next));
        timers.sort((a, b) => a.at - b.at);
        const next = done ? undefined : timers.shift();
        if (next) now = next.at;
        next?.run();
      }
      expect(now).toBeGreaterThan(0);
      expect(now).toBeLessThanOrEqual(15_000);
    }
  } finally {
    globalThis.setTimeout = real.setTimeout;
    AbortSignal.timeout = real.timeout;
  }
});

test("a native app's new tokens are saved before its call goes on", async () => {
  const key = grantTokensKey("g1");
  kv.set(key, await sealTokens(env, tokens("ana", ENDING)));
  let saved = "";
  answers[BOARD] = () => {
    saved ||= kv.get(key)!;
    return new Response("", { status: 500 });
  };
  expect((await call(link(BOARD), { authorization: "Bearer ana-phone" })).status).toBe(502);
  expect(await unsealTokens(env, saved)).toMatchObject({ a: "new-ana-refresh", r: "next-ana-refresh" });
  delete answers[BOARD];
  expect(await by(await call(link(BOARD), { authorization: "Bearer ana-phone" }))).toBe("new-ana-refresh");
  expect(provider.refreshed).toEqual(["ana-refresh"]);
});

test("the web's form links the server with its tools, without a second sign-in", async () => {
  const old = await browser(ANA, tokens("ana", ENDING));
  const first = await ask("", { ...chosen, ...old }, { url: BOARD, scope: "room" });
  expect(first.status).toBe(307);
  const r = await ask("", { ...chosen, cookie: cookieIn(first)! }, { url: BOARD, scope: "room" });
  expect(((await r.json()) as { connection: object }).connection).toMatchObject({
    title: "Board",
    needs_sign_in: false,
    signed_in: false,
    apps: [{ tool: "move_card" }],
  });
  expect(raw.query(`SELECT COUNT(*) n FROM mcp_connections`).get()).toEqual({ n: 1 });
});
