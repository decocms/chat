import { describe, expect, test } from "bun:test";
import { hubProxy } from "./hubProxy";

const call = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "inbox" } });

/** A deco.chat that knows the `good` tokens, and a session that renews to `next` (or throws). */
function setup(first: string, good: string[], next: () => string) {
  const sent: string[] = [];
  const asked: (string | undefined)[] = [];
  let token = first;
  const proxy = hubProxy({
    session: async (rejected) => {
      asked.push(rejected);
      if (rejected && rejected === token) token = next();
      return { origin: "https://chat.test", access_token: token };
    },
    machine: () => ({}),
    fetch: (async (_url: string, init: RequestInit) => {
      const auth = new Headers(init.headers).get("authorization") ?? "";
      sent.push(auth.replace("Bearer ", ""));
      const ok = good.includes(sent.at(-1) ?? "");
      return new Response(ok ? "{}" : '{"error":"invalid_token"}', { status: ok ? 200 : 401 });
    }) as unknown as typeof fetch,
  });
  return { proxy, sent, asked };
}

describe("a 401 from deco.chat", () => {
  test("a good token: one request, no refresh", async () => {
    const { proxy, sent, asked } = setup("t1", ["t1"], () => "t2");
    expect((await proxy.mcp(call, {})).status).toBe(200);
    expect(sent).toEqual(["t1"]);
    expect(asked).toEqual([undefined]);
  });
  test("a stale token: refreshes once and sends the request again", async () => {
    const { proxy, sent, asked } = setup("t1", ["t2"], () => "t2");
    expect((await proxy.mcp(call, {})).status).toBe(200);
    expect(sent).toEqual(["t1", "t2"]);
    expect(asked).toEqual([undefined, "t1"]);
  });
  test("a removed connection: the refresh is refused, the caller must log in", async () => {
    const { proxy, sent } = setup("t1", [], () => {
      throw Object.assign(new Error("Could not refresh the session."), { code: 77 });
    });
    const a = await proxy.mcp(call, {});
    expect(a).toMatchObject({ status: 502, error: "login", upstream: false });
    expect(sent).toEqual(["t1"]);
  });
  test("no network for the refresh: for a moment, not a login problem", async () => {
    const { proxy } = setup("t1", [], () => {
      throw Object.assign(new Error("unreachable"), { code: 75 });
    });
    expect(await proxy.mcp(call, {})).toMatchObject({ status: 503, error: "transient" });
  });
  test("a server that always says 401 gets one refresh, not one for each call", async () => {
    let n = 1;
    const { proxy, sent, asked } = setup("t1", [], () => `t${++n}`);
    for (let i = 0; i < 5; i++) expect((await proxy.mcp(call, {})).status).toBe(401);
    expect(asked.filter(Boolean)).toEqual(["t1"]);
    expect(sent).toEqual(["t1", "t2", "t2", "t2", "t2", "t2"]);
  });
  test("a renewed token that worked, then the connection is removed: asks for a refresh again", async () => {
    const good = ["t2"];
    let removed = false;
    const { proxy, asked } = setup("t1", good, () => {
      if (removed) throw Object.assign(new Error("refused"), { code: 77 });
      return "t2";
    });
    expect((await proxy.mcp(call, {})).status).toBe(200);
    good.length = 0;
    removed = true;
    expect(await proxy.mcp(call, {})).toMatchObject({ status: 502, error: "login" });
    expect(asked.filter(Boolean)).toEqual(["t1", "t2"]);
  });
  test("403 is not a login problem: no refresh", async () => {
    const asked: unknown[] = [];
    const proxy = hubProxy({
      session: async (r) => (asked.push(r), { origin: "https://chat.test", access_token: "t1" }),
      machine: () => ({}),
      fetch: (async () => new Response("{}", { status: 403 })) as unknown as typeof fetch,
    });
    expect((await proxy.mcp(call, {})).status).toBe(403);
    expect(asked).toEqual([undefined]);
  });
  test("5xx is not a login problem: no refresh", async () => {
    const asked: unknown[] = [];
    const proxy = hubProxy({
      session: async (r) => (asked.push(r), { origin: "https://chat.test", access_token: "t1" }),
      machine: () => ({}),
      fetch: (async () => new Response("{}", { status: 503 })) as unknown as typeof fetch,
    });
    expect((await proxy.mcp(call, {})).status).toBe(503);
    expect(asked).toEqual([undefined]);
  });
  test("no network on /mcp is not a login problem: no refresh", async () => {
    const asked: unknown[] = [];
    const proxy = hubProxy({
      session: async (r) => (asked.push(r), { origin: "https://chat.test", access_token: "t1" }),
      machine: () => ({}),
      fetch: (async () => {
        throw new Error("offline");
      }) as unknown as typeof fetch,
    });
    expect(await proxy.mcp(call, {})).toMatchObject({ status: 503, error: "transient" });
    expect(asked).toEqual([undefined]);
  });
  test("a retry that never reached deco.chat does not spend the next refresh", async () => {
    let token = "t1";
    let refreshes = 0;
    let dropRetry = true;
    const asked: (string | undefined)[] = [];
    const proxy = hubProxy({
      session: async (rejected) => {
        asked.push(rejected);
        if (rejected) token = ++refreshes === 1 ? "t2" : "t3";
        return { origin: "https://chat.test", access_token: token };
      },
      machine: () => ({}),
      fetch: (async (_url: string, init: RequestInit) => {
        const t = (new Headers(init.headers).get("authorization") ?? "").replace("Bearer ", "");
        if (t === "t1") return new Response("{}", { status: 401 });
        if (t === "t2" && dropRetry) {
          dropRetry = false;
          throw new Error("offline");
        }
        if (t === "t2") return new Response("{}", { status: 401 });
        return new Response("{}", { status: 200 });
      }) as unknown as typeof fetch,
    });
    expect(await proxy.mcp(call, {})).toMatchObject({ status: 503, error: "transient" });
    expect((await proxy.mcp(call, {})).status).toBe(200);
    expect(asked.filter(Boolean)).toEqual(["t1", "t2"]);
  });
  test("two 401s at once: the waiter gets the new token, not the refused one", async () => {
    let token = "t1";
    let refreshes = 0;
    let chain = Promise.resolve();
    const asked: (string | undefined)[] = [];
    const proxy = hubProxy({
      session: async (rejected) => {
        asked.push(rejected);
        const mine = chain.then(async () => {
          if (rejected && rejected === token) {
            refreshes++;
            await Bun.sleep(20);
            token = "t2";
          }
          return { origin: "https://chat.test", access_token: token };
        });
        chain = mine.then(
          () => undefined,
          () => undefined,
        );
        return mine;
      },
      machine: () => ({}),
      fetch: (async (_url: string, init: RequestInit) => {
        const t = (new Headers(init.headers).get("authorization") ?? "").replace("Bearer ", "");
        return new Response("{}", { status: t === "t2" ? 200 : 401 });
      }) as unknown as typeof fetch,
    });
    const [a, b] = await Promise.all([proxy.mcp(call, {}), proxy.mcp(call, {})]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(refreshes).toBe(1);
    expect(asked.filter(Boolean)).toEqual(["t1", "t1"]);
  });
});
