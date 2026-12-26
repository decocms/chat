// The session lock (cli/deco-chat.ts session()): two CLI calls that both find the access token refused make one
// refresh, and a waiter never gets the refused access token back.
//   bun test cli/sessionLock.test.ts
import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const cli = join(import.meta.dir, "deco-chat.ts");
const homes: string[] = [];

async function waitHub(home: string) {
  for (let i = 0; i < 50; i++) {
    try {
      const hub = JSON.parse(readFileSync(join(home, "hub.json"), "utf8")) as { pid?: number; port?: number };
      if (hub.pid && hub.port) return hub;
    } catch {}
    await Bun.sleep(50);
  }
  throw new Error("the test hub did not start");
}

/** One hub for this home, started before the calls: two calls at once can each spawn a hub, and hub.json keeps only one. */
async function startHub(home: string, env: Record<string, string | undefined>) {
  Bun.spawn(["bun", cli, "hub"], { env, stdout: "ignore", stderr: "ignore" }).unref();
  return waitHub(home);
}

async function stopHub(home: string) {
  let pid: number | undefined;
  try {
    pid = (JSON.parse(readFileSync(join(home, "hub.json"), "utf8")) as { pid?: number }).pid;
  } catch {}
  if (!pid) return;
  try {
    process.kill(pid, "SIGTERM");
  } catch {}
  for (let i = 0; i < 20; i++) {
    try {
      process.kill(pid, 0);
    } catch {
      return;
    }
    await Bun.sleep(50);
  }
  try {
    process.kill(pid, "SIGKILL");
  } catch {}
}

afterEach(async () => {
  for (const home of homes) await stopHub(home);
  for (const home of homes) rmSync(home, { recursive: true, force: true });
  homes.length = 0;
});

test("two refused calls refresh once, and the waiter gets the new token", async () => {
  const home = mkdtempSync(join(tmpdir(), "deco-chat-session-"));
  homes.push(home);
  let refreshes = 0;
  const seen: string[] = [];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      if (url.pathname === "/oauth/token") {
        refreshes++;
        await Bun.sleep(150);
        return Response.json({ access_token: "t2", refresh_token: "r2", expires_in: 3600 });
      }
      if (url.pathname === "/mcp") {
        const auth = req.headers.get("authorization") ?? "";
        seen.push(auth.replace("Bearer ", ""));
        if (auth !== "Bearer t2") return Response.json({ error: "invalid_token" }, { status: 401 });
        const msg = (await req.json()) as { id?: unknown; method?: string };
        if (msg.method === "tools/list")
          return Response.json({
            jsonrpc: "2.0",
            id: msg.id ?? null,
            result: { tools: [{ name: "inbox", description: "inbox", inputSchema: { properties: {} } }] },
          });
        return Response.json({
          jsonrpc: "2.0",
          id: msg.id ?? null,
          result: { content: [{ type: "text", text: "{\"ok\":true}" }] },
        });
      }
      return new Response("no", { status: 404 });
    },
  });
  const origin = `http://127.0.0.1:${server.port}`;
  writeFileSync(
    join(home, "session.json"),
    JSON.stringify({
      origin,
      client_id: "c",
      access_token: "t1",
      refresh_token: "r1",
      expires_at: Date.now() + 3_600_000,
    }),
    { mode: 0o600 },
  );
  const env = {
    ...process.env,
    DECO_CHAT_HOME: home,
    DECO_CHAT_ORIGIN: origin,
    DECO_CHAT_NO_HUB: "1",
  };
  await startHub(home, env);
  const run = () =>
    Bun.spawn(["bun", cli, "call", "inbox", "{}"], {
      env,
      stdout: "pipe",
      stderr: "pipe",
    });
  const a = run();
  const b = run();
  const [ea, eb] = await Promise.all([a.exited, b.exited]);
  server.stop(true);
  expect(ea).toBe(0);
  expect(eb).toBe(0);
  expect(refreshes).toBe(1);
  expect(seen.includes("t1")).toBe(true);
  expect(seen.filter((t) => t === "t2").length).toBeGreaterThan(0);
  expect(seen.every((t) => t === "t1" || t === "t2")).toBe(true);
  expect(JSON.parse(readFileSync(join(home, "session.json"), "utf8")).access_token).toBe("t2");
});

test("a refused refresh is asked once, writes needs-login.json, and keeps session.json", async () => {
  const home = mkdtempSync(join(tmpdir(), "deco-chat-session-"));
  homes.push(home);
  let refreshes = 0;
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      if (url.pathname === "/oauth/token") {
        refreshes++;
        await Bun.sleep(150);
        return Response.json({ error: "invalid_grant" }, { status: 400 });
      }
      if (url.pathname === "/mcp") return Response.json({ error: "invalid_token" }, { status: 401 });
      return new Response("no", { status: 404 });
    },
  });
  const origin = `http://127.0.0.1:${server.port}`;
  writeFileSync(
    join(home, "session.json"),
    JSON.stringify({
      origin,
      client_id: "c",
      access_token: "t1",
      refresh_token: "r1",
      expires_at: Date.now() + 3_600_000,
    }),
    { mode: 0o600 },
  );
  const env = {
    ...process.env,
    DECO_CHAT_HOME: home,
    DECO_CHAT_ORIGIN: origin,
    DECO_CHAT_NO_HUB: "1",
  };
  await startHub(home, env);
  const run = () =>
    Bun.spawn(["bun", cli, "call", "inbox", "{}"], {
      env,
      stdout: "pipe",
      stderr: "pipe",
    });
  const [ea, eb] = await Promise.all([run().exited, run().exited]);
  const again = Bun.spawn(["bun", cli, "call", "inbox", "{}"], { env, stdout: "pipe", stderr: "pipe" });
  const ec = await again.exited;
  const status = Bun.spawn(["bun", cli, "status"], { env, stdout: "pipe", stderr: "pipe" });
  const statusOut = await new Response(status.stdout).text();
  expect(await status.exited).toBe(0);
  server.stop(true);
  expect(ea).toBe(77);
  expect(eb).toBe(77);
  expect(ec).toBe(77);
  expect(refreshes).toBe(1);
  expect(JSON.parse(statusOut)).toMatchObject({ logged_in: false, login: "refused" });
  expect(statusOut).not.toContain("t1");
  expect(statusOut).not.toContain("r1");
  const note = readFileSync(join(home, "needs-login.json"), "utf8");
  expect(note).not.toContain("t1");
  expect(note).not.toContain("r1");
  expect(JSON.parse(readFileSync(join(home, "session.json"), "utf8")).access_token).toBe("t1");
});
