// The agent browser in the hub (cli/browserTools.ts, cli/browserAccess.ts, docs/agent-browser.md): which calls the hub
// answers itself, the room's permission (asked once in the room, kept until revoked), the switch, and the arguments.
// The browser is a fake here; scripts/browser-smoke.ts drives a real Chrome.
import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { askText, gate, grantRoom, readAccess, revokeRoom, setEnabled, type BrowserAccess } from "../cli/browserAccess";
import { bareRef, normalizeUrl } from "../cli/browserDriver";
import { integrityOf, PLAYWRIGHT_INTEGRITY, PLAYWRIGHT_VERSION } from "../cli/browserInstall";
import { BROWSER_TOOLS, browserCalls, browserMcp, checkArgs, type BrowserDeps, type CallResult } from "../cli/browserTools";
import type { ProxyAnswer } from "../cli/hubProxy";
import { readFileSync } from "node:fs";

const ROOM = "abc123room";

function fakeDriver() {
  const ran: string[] = [];
  const driver: BrowserDeps["driver"] = {
    state: async () => ({ installed: true, installing: null, open: false, tabs: [] }),
    open: async (_c, room, url) => (ran.push(`open ${room} ${url}`), { tabId: "t1", url: url ?? "about:blank", title: "", current: true, room }),
    navigate: async (_c, url) => (ran.push(`navigate ${url}`), { tabId: "t1", url, title: "", current: true }),
    snapshot: async () => (ran.push("snapshot"), { tab: { tabId: "t1", url: "x", title: "", current: true }, tree: "- button \"Go\" [ref=e2]", truncated: false, image: "UE5H" }),
    act: async (_c, a) => (ran.push(`act ${a.action} ${a.ref}`), { tab: { tabId: "t1", url: "x", title: "", current: true } }),
    evaluate: async () => ({ tab: { tabId: "t1", url: "x", title: "", current: true }, value: 2 }),
    screenshot: async () => ({ tab: { tabId: "t1", url: "x", title: "", current: true }, path: "/tmp/x.png" }),
    waitFor: async () => ({ tab: { tabId: "t1", url: "x", title: "", current: true } }),
    close: async () => ({ closed: "t1" }),
  };
  return { driver, ran };
}

/** The room tools the hub calls for the agent: post (the ask) and permission_wait (its answer). */
function fakeRoom(answer: "allow" | "deny" | null | "auto", opts: { postFails?: boolean } = {}) {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const upstream = async (name: string, args: Record<string, unknown>) => {
    calls.push({ name, args });
    if (name === "post") return opts.postFails ? { ok: false, error: "switched off here" } : { ok: true, id: 42, ...(answer === "auto" ? { auto_approved: true } : {}) };
    if (name === "permission_wait") return { decision: answer === "auto" ? "allow" : answer };
    return { ok: true };
  };
  return { calls, upstream };
}

function setup(access: BrowserAccess = { enabled: true, rooms: {} }) {
  const { driver, ran } = fakeDriver();
  const granted: string[] = [];
  let t = 1_000_000;
  const calls = browserCalls({
    driver,
    access: () => access,
    grant: (room) => {
      granted.push(room);
      access.rooms[room] = { at: t };
    },
    now: () => t,
  });
  return { calls, ran, granted, access, tick: (ms: number) => (t += ms) };
}

const json = (r: CallResult) => JSON.parse((r.content[0] as { text: string }).text) as Record<string, unknown>;

test("a room with permission runs the call; the room's ask is not posted", async () => {
  const s = setup({ enabled: true, rooms: { [ROOM]: { at: 1 } } });
  const room = fakeRoom(null);
  const r = await s.calls.call("preview_open", { room_id: ROOM, url: "example.com" }, "s_1", room.upstream);
  expect(json(r)).toMatchObject({ ok: true, tab: { tabId: "t1" } });
  expect(s.ran).toEqual([`open ${ROOM} example.com`]);
  expect(room.calls).toEqual([]);
});

test("the first call in a room asks the human; Aprovar grants the room and the call runs", async () => {
  const s = setup();
  const room = fakeRoom("allow");
  const r = await s.calls.call("preview_snapshot", { room_id: ROOM }, "s_1", room.upstream);
  expect(json(r).ok).toBe(true);
  expect(room.calls.map((c) => c.name)).toEqual(["post", "permission_wait"]);
  const post = room.calls[0].args;
  expect(post.choices).toEqual(["Aprovar", "Negar"]);
  // Opens like the plugin's permission asks (src/privateAsk.ts): private to the human, Aprovar tudo applies.
  expect(String(post.text).startsWith("⏸ Seu Claude pede permissão")).toBe(true);
  expect(String(post.text)).toContain(`browser revoke ${ROOM}`);
  expect(s.granted).toEqual([ROOM]);
  // Granted: the next call asks nothing.
  await s.calls.call("preview_snapshot", { room_id: ROOM }, "s_1", room.upstream);
  expect(room.calls.length).toBe(2);
});

test("no answer yet: pending, and the next call waits on the same ask instead of posting again", async () => {
  const s = setup();
  const room = fakeRoom(null);
  const r1 = await s.calls.call("preview_open", { room_id: ROOM }, "s_1", room.upstream);
  expect(r1.isError).toBe(true);
  expect(json(r1)).toMatchObject({ ok: false, pending: true, message_id: 42 });
  const r2 = await s.calls.call("preview_open", { room_id: ROOM }, "s_2", room.upstream);
  expect(json(r2).pending).toBe(true);
  expect(room.calls.filter((c) => c.name === "post").length).toBe(1);
  expect(s.ran).toEqual([]);
  // An ask left unanswered for 15 min is closed and asked again.
  s.tick(16 * 60_000);
  await s.calls.call("preview_open", { room_id: ROOM }, "s_1", room.upstream);
  expect(room.calls.map((c) => c.name)).toContain("permission_close");
  expect(room.calls.filter((c) => c.name === "post").length).toBe(2);
});

test("Negar: the call fails, and calls in that room fail at once for a while, without a new ask", async () => {
  const s = setup();
  const room = fakeRoom("deny");
  const r = await s.calls.call("preview_open", { room_id: ROOM }, "s_1", room.upstream);
  expect(json(r)).toMatchObject({ ok: false, denied: true });
  const again = await s.calls.call("preview_open", { room_id: ROOM }, "s_1", room.upstream);
  expect(json(again).denied).toBe(true);
  expect(room.calls.filter((c) => c.name === "post").length).toBe(1);
  s.tick(11 * 60_000);
  await s.calls.call("preview_open", { room_id: ROOM }, "s_1", room.upstream);
  expect(room.calls.filter((c) => c.name === "post").length).toBe(2);
  expect(s.granted).toEqual([]);
});

test("Aprovar tudo approves the ask as it is posted: no wait", async () => {
  const s = setup();
  const room = fakeRoom("auto");
  const r = await s.calls.call("preview_open", { room_id: ROOM }, "s_1", room.upstream);
  expect(json(r).ok).toBe(true);
  expect(room.calls.map((c) => c.name)).toEqual(["post"]);
  expect(s.granted).toEqual([ROOM]);
});

test("the ask can't be posted (agent off in the room, old server): the call says why", async () => {
  const s = setup();
  const room = fakeRoom(null, { postFails: true });
  const r = await s.calls.call("preview_open", { room_id: ROOM }, "s_1", room.upstream);
  expect(String(json(r).error)).toContain("switched off here");
  expect(s.ran).toEqual([]);
});

test("the computer's switch off, or no room: refused before any ask", async () => {
  const off = setup({ enabled: false, rooms: { [ROOM]: { at: 1 } } });
  const room = fakeRoom("allow");
  expect(json(await off.calls.call("preview_open", { room_id: ROOM }, "s_1", room.upstream))).toMatchObject({ ok: false, off: true });
  const none = setup();
  expect(String(json(await none.calls.call("preview_open", {}, "s_1", room.upstream)).error)).toContain("No room");
  expect(room.calls).toEqual([]);
});

test("preview_status reads without the permission and says the room's access", async () => {
  const s = setup();
  const room = fakeRoom("allow");
  expect(json(await s.calls.call("preview_status", { room_id: ROOM }, "s_1", room.upstream))).toMatchObject({ ok: true, access: "not_asked" });
  expect(room.calls).toEqual([]);
});

test("arguments are checked like the server's tools: unknown names, types, enums, required", async () => {
  const act = BROWSER_TOOLS.find((t) => t.name === "preview_act")!;
  expect(checkArgs(act, { action: "click", ref: "e1" })).toBeNull();
  expect(checkArgs(act, { action: "click", selector: "#x" })).toContain("unknown argument selector");
  expect(checkArgs(act, { action: "tap" })).toContain("must be one of");
  expect(checkArgs(act, { action: "click", x: "10" })).toBe("x must be a number");
  expect(checkArgs(act, { ref: "e1" })).toBe("preview_act needs action");
  expect(checkArgs(act, { action: "select", values: ["M", 2] })).toBe("values must be an array of strings");
  const s = setup({ enabled: true, rooms: { [ROOM]: { at: 1 } } });
  expect(json(await s.calls.call("preview_act", { room_id: ROOM, action: "tap" }, "s_1", fakeRoom(null).upstream)).ok).toBe(false);
  expect(s.ran).toEqual([]);
});

test("every tool takes room_id (the CLI fills it from the folder) and follows T3 Code's names", () => {
  for (const t of BROWSER_TOOLS) {
    expect(t.name.startsWith("preview_")).toBe(true);
    expect(t.inputSchema.properties.room_id).toBeDefined();
  }
  expect(BROWSER_TOOLS.map((t) => t.name)).toEqual(["preview_status", "preview_open", "preview_navigate", "preview_snapshot", "preview_act", "preview_evaluate", "preview_screenshot", "preview_wait_for", "preview_close"]);
});

test("a snapshot's image goes as an MCP image part (the CLI saves it to a file)", async () => {
  const s = setup({ enabled: true, rooms: { [ROOM]: { at: 1 } } });
  const r = await s.calls.call("preview_snapshot", { room_id: ROOM, includeImage: true }, "s_1", fakeRoom(null).upstream);
  expect(r.content[1]).toEqual({ type: "image", data: "UE5H", mimeType: "image/png" });
  expect(json(r).image).toBeUndefined();
});

// ---- the hub's /mcp ----

function hub(access: BrowserAccess = { enabled: true, rooms: { [ROOM]: { at: 1 } } }) {
  const s = setup(access);
  const sent: { body: Record<string, any>; headers: Record<string, unknown> }[] = [];
  const upstream = async (body: string, incoming: Record<string, string | string[] | undefined>): Promise<ProxyAnswer> => {
    const b = JSON.parse(body) as { id: unknown; method: string; params?: { name?: string } };
    sent.push({ body: b, headers: incoming });
    const result = b.method === "tools/list" ? { tools: [{ name: "post" }, { name: "read_room" }] } : { content: [{ type: "text", text: JSON.stringify({ ok: true, id: 7 }) }] };
    return { status: 200, body: JSON.stringify({ jsonrpc: "2.0", id: b.id, result }), contentType: "application/json", upstream: true };
  };
  return { ...s, sent, mcp: browserMcp(upstream, s.calls, () => 0) };
}
const rpc = (method: string, params: unknown = {}) => JSON.stringify({ jsonrpc: "2.0", id: 9, method, params });

test("the hub answers preview_* itself: nothing goes to deco.chat but the usage count", async () => {
  const h = hub();
  const a = await h.mcp(rpc("tools/call", { name: "preview_navigate", arguments: { room_id: ROOM, url: "https://x.test" } }), { "mcp-session-id": "s_1" });
  expect(a.upstream).toBe(false);
  const out = JSON.parse(a.body) as { id: number; result: CallResult };
  expect(out.id).toBe(9);
  expect(json(out.result)).toMatchObject({ ok: true });
  await new Promise((r) => setTimeout(r, 0));
  // Only the usage count, with the caller's headers, and never the URL.
  expect(h.sent.map((s) => s.body.params?.name)).toEqual(["hub_tool_used"]);
  expect(h.sent[0].body.params.arguments).toEqual({ tool: "preview_navigate", ok: true, ms: 0 });
  expect(h.sent[0].headers["mcp-session-id"]).toBe("s_1");
});

test("tools/list gets the preview_* tools; other calls go on to deco.chat unchanged", async () => {
  const h = hub();
  const list = JSON.parse((await h.mcp(rpc("tools/list"), {})).body) as { result: { tools: { name: string }[] } };
  expect(list.result.tools.map((t) => t.name)).toEqual(["post", "read_room", ...BROWSER_TOOLS.map((t) => t.name)]);
  const a = await h.mcp(rpc("tools/call", { name: "read_room", arguments: {} }), {});
  expect(a.upstream).toBe(true);
  expect(h.sent.at(-1)?.body.params?.name).toBe("read_room");
});

test("a pending ask is not counted as a call", async () => {
  const h = hub({ enabled: true, rooms: {} });
  // The fake upstream answers post with id 7 and permission_wait with no decision.
  const a = await h.mcp(rpc("tools/call", { name: "preview_open", arguments: { room_id: ROOM } }), {});
  expect(json((JSON.parse(a.body) as { result: CallResult }).result).pending).toBe(true);
  await new Promise((r) => setTimeout(r, 0));
  expect(h.sent.map((s) => s.body.params?.name)).toEqual(["post", "permission_wait"]);
});

// ---- the settings file, the URL rules, the pinned download ----

test("browser.json: on by default, grant, revoke one or all, off; 0600", () => {
  const home = mkdtempSync(join(tmpdir(), "browser-access-"));
  try {
    expect(readAccess(home)).toEqual({ enabled: true, rooms: {} });
    grantRoom(home, ROOM, 5, 10);
    grantRoom(home, "other12", undefined, 11);
    grantRoom(home, "../bad", undefined, 12);
    expect(readAccess(home).rooms).toEqual({ [ROOM]: { at: 10, message_id: 5 }, other12: { at: 11 } });
    expect(statSync(join(home, "browser.json")).mode & 0o777).toBe(0o600);
    expect(gate(readAccess(home), ROOM)).toEqual({ ok: true });
    expect(revokeRoom(home, ROOM)).toEqual([ROOM]);
    expect(gate(readAccess(home), ROOM)).toEqual({ ok: false, why: "ask" });
    expect(revokeRoom(home, "all")).toEqual(["other12"]);
    setEnabled(home, false);
    expect(gate(readAccess(home), "other12")).toEqual({ ok: false, why: "off" });
    expect(gate(readAccess(home), undefined).ok).toBe(false);
    expect(askText(ROOM, "my-cli")).toContain(`my-cli browser revoke ${ROOM}`);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("URLs: any site, a bare host gets https, a local one http; no javascript:, data: or chrome:", () => {
  expect(normalizeUrl("example.com/a")).toBe("https://example.com/a");
  expect(normalizeUrl("localhost:3000")).toBe("http://localhost:3000/");
  expect(normalizeUrl("127.0.0.1:8787/x")).toBe("http://127.0.0.1:8787/x");
  expect(normalizeUrl("example.com:8080")).toBe("https://example.com:8080/");
  expect(normalizeUrl("http://intranet.local/")).toBe("http://intranet.local/");
  expect(normalizeUrl("file:///tmp/a.html")).toBe("file:///tmp/a.html");
  expect(normalizeUrl("about:blank")).toBe("about:blank");
  for (const bad of ["javascript:alert(1)", "data:text/html,hi", "chrome://settings", ""]) expect(normalizeUrl(bad)).toBeInstanceOf(Error);
  expect(bareRef("aria-ref=e12")).toBe("e12");
  expect(bareRef(" f1e3 ")).toBe("f1e3");
});

test("the playwright-core the hub downloads is the one in bun.lock, with the same integrity", () => {
  const lock = readFileSync(join(import.meta.dir, "..", "bun.lock"), "utf8");
  const line = lock.split("\n").find((l) => l.includes(`"playwright-core": ["playwright-core@`));
  expect(line).toContain(`playwright-core@${PLAYWRIGHT_VERSION}`);
  expect(line).toContain(PLAYWRIGHT_INTEGRITY);
  expect(integrityOf(new TextEncoder().encode("x"))).toMatch(/^sha512-[A-Za-z0-9+/]+=*$/);
});
