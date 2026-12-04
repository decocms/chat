// The live view of the agent browser (cli/browserLive.ts, docs/agent-browser.md "Live view"): the state the deco.chat
// app reads, and the MJPEG stream of the agent's tab: a screencast only while a viewer is connected, frames capped by
// a held ack, the stream follows the agent to another tab. The page and its CDP session are fakes here;
// scripts/agent-browser-smoke.ts checks a real Chrome's screencast.
import { expect, test } from "bun:test";
import { createServer } from "node:http";
import { ACTIVE_MS, agentOf, browserActivity, browserLive, MAX_VIEWERS, type LiveTab } from "../cli/browserLive";
import { browserCalls, browserMcp, type BrowserDeps } from "../cli/browserTools";
import { hubRequestOk, HUB_TOKEN_HEADER } from "../cli/hubAuth";
import type { ProxyAnswer } from "../cli/hubProxy";

type Handler = (p: unknown) => void;
function fakeCdp(log: string[]) {
  const on = new Map<string, Handler>();
  return {
    log,
    emit: (event: string, p: unknown) => on.get(event)?.(p),
    send: async (method: string, params?: unknown) => (log.push(`${method}${params && method === "Page.screencastFrameAck" ? ` ${(params as { sessionId: number }).sessionId}` : ""}`), {}),
    on: (event: string, h: Handler) => (on.set(event, h), undefined),
    detach: async () => void log.push("detach"),
  };
}
type FakeCdp = ReturnType<typeof fakeCdp>;

function page(url: string, title: string): LiveTab["page"] {
  return { url: () => url, title: async () => title, context: () => ({}) } as unknown as LiveTab["page"];
}

function setup(opts: { fps?: number } = {}) {
  let t = 1_000_000;
  const activity = browserActivity(() => t);
  const log: string[] = [];
  const cdps: { page: LiveTab["page"]; cdp: FakeCdp }[] = [];
  let open = true;
  let tab: LiveTab | null = { id: "t1", page: page("https://shop.example/p/1", "Produto 1"), room: "room123abc" };
  const live = browserLive({
    driver: { isOpen: () => open, liveTab: () => (open ? tab : null) },
    activity,
    now: () => t,
    fps: opts.fps ?? 1000,
    cdp: async (p) => {
      const cdp = fakeCdp(log);
      cdps.push({ page: p, cdp });
      log.push(`attach ${(p as { url: () => string }).url()}`);
      return cdp;
    },
  });
  return {
    live,
    activity,
    log,
    cdps,
    tick: (ms: number) => (t += ms),
    setTab: (x: LiveTab | null) => (tab = x),
    close: () => (open = false),
  };
}
const settle = () => new Promise((r) => setTimeout(r, 15));
const jpeg = (n: number) => Buffer.from([0xff, 0xd8, 0xff, n, 0xff, 0xd9]);
const frame = (cdp: FakeCdp, n: number, sessionId = n) => cdp.emit("Page.screencastFrame", { data: jpeg(n).toString("base64"), sessionId, metadata: {} });

test("agentOf: the agent id of x-deco-chat-agent, never its nonce", () => {
  const id = `a_${"1".repeat(32)}`;
  expect(agentOf(`${id}:${"f".repeat(32)}`)).toBe(id);
  expect(agentOf(id)).toBeUndefined();
  expect(agentOf("anything")).toBeUndefined();
  expect(agentOf(undefined)).toBeUndefined();
});

test("state: idle before any call, active while a call runs and ACTIVE_MS after it, idle again later", async () => {
  const s = setup();
  let st = await s.live.state();
  expect(st).toMatchObject({ ok: true, open: true, active: false, busy: false, tool: null, room: "room123abc", idle_ms: null, tab: { tabId: "t1", url: "https://shop.example/p/1", title: "Produto 1" } });
  const end = s.activity.begin("preview_act", "room123abc", "a_x");
  s.tick(60_000);
  st = await s.live.state();
  expect(st).toMatchObject({ active: true, busy: true, tool: "preview_act", agent: "a_x" });
  end();
  s.tick(ACTIVE_MS - 1);
  expect((await s.live.state()).active).toBe(true);
  s.tick(2);
  st = await s.live.state();
  expect(st).toMatchObject({ active: false, busy: false, idle_ms: ACTIVE_MS + 1 });
  s.close();
  st = await s.live.state();
  expect(st).toMatchObject({ open: false, active: false, tab: null });
});

test("stream: the screencast starts with the first viewer, sends JPEG frames, and stops with the last", async () => {
  const s = setup();
  expect(s.cdps.length).toBe(0); // nobody watches: no screencast
  const got: Buffer[] = [];
  const stop = s.live.watch((j) => got.push(j));
  await settle();
  expect(s.log).toEqual(["attach https://shop.example/p/1", "Page.startScreencast"]);
  frame(s.cdps[0].cdp, 1);
  await settle();
  expect(got.map((b) => b[3])).toEqual([1]);
  expect(s.log).toContain("Page.screencastFrameAck 1");
  // A second viewer gets the newest frame at once (a still page sends no new one).
  const second: Buffer[] = [];
  const stop2 = s.live.watch((j) => second.push(j));
  expect(second.map((b) => b[3])).toEqual([1]);
  stop();
  await settle();
  expect(s.log).not.toContain("Page.stopScreencast");
  stop2();
  await settle();
  expect(s.log.slice(-2)).toEqual(["Page.stopScreencast", "detach"]);
  expect(s.live.viewers()).toBe(0);
});

test("stream: the ack waits one frame interval, so Chrome sends at most fps frames a second", async () => {
  const s = setup({ fps: 20 }); // 50 ms
  const stop = s.live.watch(() => {});
  await settle();
  frame(s.cdps[0].cdp, 7);
  await new Promise((r) => setTimeout(r, 10));
  expect(s.log).not.toContain("Page.screencastFrameAck 7");
  await new Promise((r) => setTimeout(r, 60));
  expect(s.log).toContain("Page.screencastFrameAck 7");
  stop();
});

test("stream: follows the agent to another tab, and waits while no tab is open", async () => {
  const s = setup();
  const got: Buffer[] = [];
  const stop = s.live.watch((j) => got.push(j));
  await settle();
  s.setTab({ id: "t2", page: page("https://other.example/", "Outra") });
  await new Promise((r) => setTimeout(r, 600)); // FOLLOW_MS
  expect(s.log).toEqual(["attach https://shop.example/p/1", "Page.startScreencast", "Page.stopScreencast", "detach", "attach https://other.example/", "Page.startScreencast"]);
  // A frame of the old tab's session after the switch is dropped.
  frame(s.cdps[0].cdp, 3);
  frame(s.cdps[1].cdp, 4);
  expect(got.map((b) => b[3])).toEqual([4]);
  s.setTab(null);
  await new Promise((r) => setTimeout(r, 600));
  expect(s.log.slice(-2)).toEqual(["Page.stopScreencast", "detach"]);
  stop();
});

/** The routes on a real HTTP server with the hub's own check in front (as cli/deco-chat.ts hub does). */
async function server(live: ReturnType<typeof browserLive>) {
  const token = "t".repeat(64);
  let port = 0;
  const srv = createServer((req, res) => {
    if (!hubRequestOk(req.headers, port, token)) return void res.writeHead(401).end("deco-chat hub: unauthorized");
    if (!live.route(new URL(req.url ?? "/", "http://hub").pathname, req, res)) res.writeHead(404).end();
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  port = (srv.address() as { port: number }).port;
  return { srv, base: `http://127.0.0.1:${port}`, token };
}

test("routes: the state as JSON and the stream as multipart JPEG, only with the hub's token and without an Origin", async () => {
  const s = setup();
  const { srv, base, token } = await server(s.live);
  try {
    expect((await fetch(`${base}/browser/live/state`)).status).toBe(401);
    expect((await fetch(`${base}/browser/live/state`, { headers: { [HUB_TOKEN_HEADER]: token, origin: "https://evil.example" } })).status).toBe(401);
    const st = await fetch(`${base}/browser/live/state`, { headers: { [HUB_TOKEN_HEADER]: token } });
    expect(st.status).toBe(200);
    expect(((await st.json()) as { tab: { title: string } }).tab.title).toBe("Produto 1");
    expect((await fetch(`${base}/browser/live`)).status).toBe(401);

    const ac = new AbortController();
    const r = await fetch(`${base}/browser/live`, { headers: { [HUB_TOKEN_HEADER]: token }, signal: ac.signal });
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("multipart/x-mixed-replace; boundary=frame");
    await settle();
    frame(s.cdps[0].cdp, 9);
    const reader = r.body!.getReader();
    let buf = Buffer.alloc(0);
    while (!buf.includes(Buffer.from([0xff, 0xd9]))) buf = Buffer.concat([buf, Buffer.from((await reader.read()).value!)]);
    const text = buf.toString("latin1");
    expect(text.startsWith("--frame\r\nContent-Type: image/jpeg\r\nContent-Length: 6\r\n\r\n")).toBe(true);
    expect([...buf.subarray(buf.indexOf("\r\n\r\n") + 4, buf.indexOf("\r\n\r\n") + 10)]).toEqual([...jpeg(9)]);
    expect(s.live.viewers()).toBe(1);
    await reader.cancel();
    ac.abort();
    for (let i = 0; i < 40 && s.live.viewers(); i++) await new Promise((r) => setTimeout(r, 25));
    expect(s.live.viewers()).toBe(0);
    expect(s.log.slice(-2)).toEqual(["Page.stopScreencast", "detach"]);
  } finally {
    srv.close();
  }
});

test("routes: at most MAX_VIEWERS streams at a time", async () => {
  const s = setup();
  const stops = Array.from({ length: MAX_VIEWERS }, () => s.live.watch(() => {}));
  const { srv, base, token } = await server(s.live);
  try {
    expect((await fetch(`${base}/browser/live`, { headers: { [HUB_TOKEN_HEADER]: token } })).status).toBe(429);
  } finally {
    srv.close();
    for (const stop of stops) stop();
  }
});

test("an older call that ends after a newer one began does not change the newer call's time (review #883)", () => {
  let t = 1_000;
  const activity = browserActivity(() => t);
  const endOld = activity.begin("preview_wait_for", "room123abc", "a_old");
  t = 2_000;
  const endNew = activity.begin("preview_act", "room123abc", "a_new");
  t = 3_000;
  endOld();
  expect(activity.get()).toEqual({ last: { tool: "preview_act", room: "room123abc", agent: "a_new", at: 2_000 }, busy: 1 });
  t = 4_000;
  endNew();
  expect(activity.get()).toEqual({ last: { tool: "preview_act", room: "room123abc", agent: "a_new", at: 4_000 }, busy: 0 });
});

test("the hub's /mcp: a preview_* call marks the browser driven, with its room and the agent id (no nonce)", async () => {
  let t = 5_000;
  const activity = browserActivity(() => t);
  const driver = {
    open: async (_c: string, room: string, url?: string) => ({ tabId: "t1", url: url ?? "", title: "", current: true, room }),
    state: async () => ({ installed: true, installing: null, open: true, tabs: [] }),
  } as unknown as BrowserDeps["driver"];
  const calls = browserCalls({ driver, activity, access: () => ({ enabled: true, rooms: { room123abc: { at: 1 } } }), grant: () => {}, now: () => t });
  const upstream = async (): Promise<ProxyAnswer> => ({ status: 200, body: JSON.stringify({ result: { content: [{ type: "text", text: "{}" }] } }), contentType: "application/json", upstream: true });
  const mcp = browserMcp(upstream, calls, () => t);
  const agent = `a_${"2".repeat(32)}`;
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "preview_open", arguments: { room_id: "room123abc", url: "https://x.example" } } });
  await mcp(body, { "mcp-session-id": "s1", "x-deco-chat-agent": `${agent}:${"9".repeat(32)}` });
  expect(activity.get()).toEqual({ last: { tool: "preview_open", room: "room123abc", agent, at: 5_000 }, busy: 0 });
  // preview_status reads only: it does not count as driving.
  t = 9_000;
  const status = JSON.parse((await mcp(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "preview_status", arguments: { room_id: "room123abc" } } }), {})).body) as { result: { isError?: boolean; content: { text: string }[] } };
  // The status call succeeded (review #883: a driver without state() failed before the read-only path).
  expect(status.result.isError).toBeUndefined();
  expect(JSON.parse(status.result.content[0].text)).toMatchObject({ ok: true, access: "allowed" });
  expect(activity.get()).toEqual({ last: { tool: "preview_open", room: "room123abc", agent, at: 5_000 }, busy: 0 });
});

test("a call in a room without the permission does not mark the browser driven", async () => {
  const activity = browserActivity();
  const driver = { open: async () => ({ tabId: "t1", url: "", title: "", current: true }) } as unknown as BrowserDeps["driver"];
  const calls = browserCalls({ driver, activity, access: () => ({ enabled: true, rooms: {} }), grant: () => {}, waitSeconds: 0 });
  const r = await calls.call("preview_open", { room_id: "room123abc" }, "s1", async (name) => (name === "post" ? { ok: true, id: 1 } : {}));
  expect(r.isError).toBe(true);
  expect(activity.get()).toEqual({ last: null, busy: 0 });
});
