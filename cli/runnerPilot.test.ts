import { expect, test } from "bun:test";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { HUB_TOKEN_HEADER } from "./hubAuth";

const CLI = resolve(import.meta.dir, "deco-chat.ts");
const MACHINE = `m_${"a".repeat(32)}`;
const ROOM = "fixture12345";
const OWNER = "pilot@example.test";
const TOKEN = `${OWNER}:grant-a:fixture-secret`;

async function eventually<T>(
  read: () => T | Promise<T | undefined> | undefined,
): Promise<T> {
  for (let i = 0; i < 100; i++) {
    const value = await read();
    if (value !== undefined) return value;
    await sleep(30);
  }
  throw new Error("The fixture did not reach the expected state");
}

async function fixture(run: (f: ReturnType<typeof setup>) => Promise<void>) {
  const f = setup();
  try {
    await run(f);
  } finally {
    await f.close();
  }
}

function setup() {
  const dir = mkdtempSync(join(tmpdir(), "deco-runner-pilot-"));
  const children = new Map<
    ChildProcessWithoutNullStreams,
    Promise<{ code: number | null; stdout: string; stderr: string }>
  >();
  const env = {
    PATH: process.env.PATH,
    SystemRoot: process.env.SystemRoot,
    HOME: dir,
    USERPROFILE: dir,
    DECO_CHAT_HOME: dir,
    CLAUDE_CODE_SESSION_ID: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    DECO_CHAT_NO_PLUGIN_UPDATE: "1",
  };
  let pings = 0;
  let replyToPing: () => boolean | Promise<boolean> = () => true;
  const tools: string[] = [];
  const upstream = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req, server) {
      if (req.headers.get("authorization") !== `Bearer ${TOKEN}`)
        return new Response(null, { status: 401 });
      if (server.upgrade(req)) return;
      const rpc = (await req.json()) as {
        id: number;
        method: string;
        params?: { name: string };
      };
      if (rpc.method === "ping") {
        pings++;
        if (!(await replyToPing())) return new Response(null, { status: 401 });
        return Response.json({ jsonrpc: "2.0", id: rpc.id, result: {} });
      }
      if (rpc.method === "tools/list")
        return Response.json({
          jsonrpc: "2.0",
          id: rpc.id,
          result: { tools: [{ name: "wait_for_messages", inputSchema: {} }] },
        });
      tools.push(rpc.params?.name ?? "unknown");
      return Response.json({
        jsonrpc: "2.0",
        id: rpc.id,
        result: { content: [{ type: "text", text: "{}" }] },
      });
    },
    websocket: { message() {} },
  });
  const session = {
    origin: upstream.url.origin,
    client_id: "fixture-client",
    access_token: TOKEN,
    expires_at: Date.now() + 3600_000,
  };
  const save = (name: string, data: unknown) =>
    writeFileSync(join(dir, name), JSON.stringify(data));
  const read = <T>(name: string): T | undefined => {
    try {
      return JSON.parse(readFileSync(join(dir, name), "utf8"));
    } catch {
      return undefined;
    }
  };
  save("session.json", session);
  save("machine.json", { id: MACHINE });
  save("backfill.json", { done: Date.now() });
  save("update.json", { at: Date.now() });
  const start = (...args: string[]) => {
    const child = spawn(process.execPath, [CLI, ...args], { env, cwd: dir });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    const done = new Promise<{
      code: number | null;
      stdout: string;
      stderr: string;
    }>((resolve, reject) => {
      child
        .once("error", reject)
        .once("close", (code) => resolve({ code, stdout, stderr }));
    });
    children.set(child, done);
    return { child, done };
  };
  const owner = () =>
    read<{
      pid: number;
      port: number;
      token: string;
      pilotGeneration?: string;
    }>("hub.json");
  const control = async (action: string) => {
    const h = owner()!;
    const response = await fetch(
      `http://127.0.0.1:${h.port}/runner-pilot?action=${action}`,
      {
        method: action === "status" ? "GET" : "POST",
        headers: { [HUB_TOKEN_HEADER]: h.token },
      },
    );
    return response.json() as Promise<{
      state: string;
      managed_execution: boolean;
    }>;
  };
  return {
    dir,
    save,
    read,
    session,
    start,
    owner,
    control,
    tools,
    pings: () => pings,
    onPing: (reply: typeof replyToPing) => {
      replyToPing = reply;
    },
    waitFor: (state: string) =>
      eventually(async () => {
        const reply = await control("status").catch(() => undefined);
        if (reply?.state === state) return reply;
      }),
    async close() {
      // These handles only belong to processes that this test launched with the private profile above.
      for (const child of children.keys())
        if (child.exitCode === null && child.signalCode === null) child.kill();
      await Promise.allSettled(children.values());
      await upstream.stop(true);
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

async function bootPilot(f: ReturnType<typeof setup>) {
  const legacy = f.start("hub");
  await eventually(f.owner);
  const enabled = await f.start("runner-pilot", "enable").done;
  expect(enabled.code).toBe(0);
  expect(await f.control("rotate")).toMatchObject({ state: "hub-restart" });
  expect((await legacy.done).code).toBe(0);
  const candidates = [f.start("hub"), f.start("hub"), f.start("hub")];
  const owner = await eventually(() => {
    const h = f.owner();
    return h?.pilotGeneration ? h : undefined;
  });
  const losers = candidates.filter((c) => c.child.pid !== owner.pid);
  expect(losers).toHaveLength(2);
  expect(
    (await Promise.all(losers.map((c) => c.done))).map((r) => r.code),
  ).toEqual([0, 0]);
  return candidates.find((c) => c.child.pid === owner.pid)!;
}

test("one probe for concurrent watch and listen; app stdin closes without stopping the manual listen", async () => {
  await fixture(async (f) => {
    const hub = await bootPilot(f);
    expect(await f.control("status")).toEqual({
      pilot: true,
      state: "idle",
      managed_execution: false,
    });
    expect((await f.start("status").done).code).toBe(0);
    expect((await f.start("call", "wait_for_messages", "{}").done).code).toBe(
      0,
    );
    expect((await f.control("status")).state).toBe("idle");
    expect(f.pings()).toBe(1);
    const app = f.start("watch", "--app");
    const listener = f.start("listen", "--room", ROOM);
    const concurrent = Array.from({ length: 8 }, () => f.control("ensure"));
    await Promise.all(concurrent);
    expect((await f.waitFor("observing")).managed_execution).toBe(false);
    await eventually(() => {
      const rows = Object.values(
        f.read<Record<string, { book: string }[]>>("hub-live.json") ?? {},
      ).flat();
      return rows.find((row) => row.book === ROOM);
    });
    expect(f.pings()).toBe(2);
    app.child.stdin.end();
    expect(await app.done).toMatchObject({ code: 0, stdout: "" });
    expect(listener.child.exitCode).toBeNull();
    expect((await f.control("status")).state).toBe("observing");
    expect(f.tools.every((tool) => tool === "wait_for_messages")).toBe(true);
    expect((await f.start("logout").done).code).toBe(0);
    expect((await f.waitFor("disabled")).managed_execution).toBe(false);
    expect(hub.child.exitCode).toBeNull();
  });
}, 12_000);

test("a legacy PID, a changed login, and a refused OAuth grant all block supervision", async () => {
  await fixture(async (f) => {
    await bootPilot(f);
    f.save("herdr.pid", process.pid);
    expect((await f.control("ensure")).state).toBe("legacy-runner");
    expect(f.pings()).toBe(1);
    rmSync(join(f.dir, "herdr.pid"));
    f.save("session.json", {
      ...f.session,
      access_token: `${OWNER}:grant-b:fixture-other-secret`,
    });
    expect((await f.control("ensure")).state).toBe("signed-out");
    f.save("session.json", f.session);
    f.onPing(() => false);
    await f.control("ensure");
    expect((await f.waitFor("unavailable")).managed_execution).toBe(false);
  });
}, 12_000);

test("disabling the pilot during authentication prevents a delayed approval from applying", async () => {
  await fixture(async (f) => {
    f.start("hub");
    await eventually(f.owner);
    let allow: (ok: boolean) => void = () => {};
    f.onPing(
      () =>
        new Promise((resolve) => {
          allow = resolve;
        }),
    );
    const pending = f.start("runner-pilot", "enable");
    await eventually(() => (f.pings() === 1 ? true : undefined));
    expect((await f.start("runner-pilot", "disable").done).code).toBe(0);
    allow(true);
    expect((await pending.done).code).toBe(1);
    expect((await f.control("ensure")).state).toBe("disabled");
  });
}, 12_000);

test("an authenticated hub upgrade changes generation and only watch or listen requests a new probe", async () => {
  await fixture(async (f) => {
    const hub = await bootPilot(f);
    const old = f.owner()!;
    await f.control("ensure");
    await f.waitFor("observing");
    const path = `http://127.0.0.1:${old.port}/runner-pilot?action=rotate&version=9.0.0`;
    expect((await fetch(path, { method: "POST" })).status).toBe(401);
    expect(f.owner()?.pilotGeneration).toBe(old.pilotGeneration);
    expect(
      (
        await fetch(path, {
          method: "POST",
          headers: { [HUB_TOKEN_HEADER]: old.token },
        })
      ).status,
    ).toBe(200);
    expect((await hub.done).code).toBe(0);
    f.start("hub");
    const next = await eventually(f.owner);
    expect(next.pid).not.toBe(old.pid);
    expect(next.pilotGeneration).not.toBe(old.pilotGeneration);
    expect((await f.control("status")).state).toBe("idle");
    const app = f.start("watch", "--app");
    await f.waitFor("observing");
    app.child.stdin.write('{"click":"quit"}\n');
    expect(await app.done).toMatchObject({ code: 0, stdout: "" });
    expect((await f.control("status")).state).toBe("observing");
  });
}, 12_000);
