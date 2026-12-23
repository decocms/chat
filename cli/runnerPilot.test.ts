import { expect, test } from "bun:test";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { HUB_TOKEN_HEADER } from "./hubAuth";
import { runnerPilotPort } from "./runnerPilot";

const CLI =
  process.env.DECO_PILOT_TEST_CLI ?? resolve(import.meta.dir, "deco-chat.ts");
const RUNTIME = process.env.DECO_PILOT_TEST_RUNTIME ?? process.execPath;
const ROOM = "fixture12345";
const OWNER = "pilot@example.test";
const TOKEN = `${OWNER}:grant-a:fixture-secret`;
const MACHINE = `m_${"a".repeat(32)}`;
const OTHER_TOKEN = "other@example.test:grant-b:fixture-other-secret";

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

function reserveProfile() {
  for (let attempt = 0; attempt < 16; attempt++) {
    const dir = mkdtempSync(join(tmpdir(), "deco-runner-pilot-"));
    const canonical = realpathSync(dir);
    const port = runnerPilotPort(
      process.platform === "win32" ? canonical.toLowerCase() : canonical,
    );
    try {
      const hold = Bun.serve({
        hostname: "127.0.0.1",
        port,
        fetch: () => new Response("fixture port reservation"),
      });
      return { dir, port, hold };
    } catch (error) {
      rmSync(dir, { recursive: true, force: true });
      if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE") throw error;
    }
  }
  throw new Error("No free loopback port for a synthetic profile");
}

function setup() {
  const { dir, port, hold } = reserveProfile();
  let reserved: typeof hold | undefined = hold;
  const releasePort = async () => {
    const server = reserved;
    reserved = undefined;
    await server?.stop(true);
  };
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
    DECO_CHAT_HERDR_PORT: "0",
    DECO_CHAT_HC: join(dir, "hc"),
  };
  let pings = 0;
  let replyToPing: () => boolean | Promise<boolean> = () => true;
  let replyToCheckIn: () => unknown = () => ({});
  const sockets = new Set<import("bun").ServerWebSocket<unknown>>();
  const tools: string[] = [];
  const upstream = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req, server) {
      if (
        ![TOKEN, OTHER_TOKEN].some(
          (token) => req.headers.get("authorization") === `Bearer ${token}`,
        )
      )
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
          result: {
            tools: ["wait_for_messages", "claude_rooms"].map((name) => ({
              name,
              inputSchema: {},
            })),
          },
        });
      tools.push(rpc.params?.name ?? "unknown");
      const result =
        rpc.params?.name === "claude_rooms" ? await replyToCheckIn() : {};
      return Response.json({
        jsonrpc: "2.0",
        id: rpc.id,
        result: { content: [{ type: "text", text: JSON.stringify(result) }] },
      });
    },
    websocket: {
      message() {},
      open: (socket) => {
        sockets.add(socket);
      },
      close: (socket) => {
        sockets.delete(socket);
      },
    },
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
  writeFileSync(
    env.DECO_CHAT_HC,
    "#!/bin/sh\nprintf '{\"terminals\":[]}\\n'\n",
    { mode: 0o700 },
  );
  const startWith = (extra: NodeJS.ProcessEnv, ...args: string[]) => {
    const child = spawn(RUNTIME, [CLI, ...args], {
      env: { ...env, ...extra },
      cwd: dir,
    });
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
  const start = (...args: string[]) => startWith({}, ...args);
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
      desired?: string;
      desired_source?: string;
    }>;
  };
  return {
    dir,
    port,
    releasePort,
    save,
    read,
    session,
    start,
    startWith,
    owner,
    control,
    tools,
    sockets,
    onCheckIn: (reply: typeof replyToCheckIn) => {
      replyToCheckIn = reply;
    },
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
      await releasePort();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

async function bootPilot(f: ReturnType<typeof setup>) {
  // Hold the port while Bun assigns the fixture's upstream listener, then let the real CLI hubs compete for it.
  await f.releasePort();
  const candidates = [f.start("hub"), f.start("hub"), f.start("hub")];
  const owner = await eventually(f.owner);
  expect(owner.pilotGeneration).toBeDefined();
  const losers = candidates.filter((c) => c.child.pid !== owner.pid);
  expect(losers).toHaveLength(2);
  expect(
    (await Promise.all(losers.map((c) => c.done))).map((r) => r.code),
  ).toEqual([0, 0]);
  return candidates.find((c) => c.child.pid === owner.pid)!;
}

test("one probe for simultaneous manual listen and watch; app exit stops only the legacy runner", async () => {
  await fixture(async (f) => {
    const hub = await bootPilot(f);
    const app = f.start("watch", "--app");
    const listener = f.start("listen", "--room", ROOM);
    expect((await f.waitFor("observing")).managed_execution).toBe(false);
    await eventually(() => {
      const rows = Object.values(
        f.read<Record<string, { book: string }[]>>("hub-live.json") ?? {},
      ).flat();
      return rows.find((row) => row.book === ROOM);
    });
    await eventually(() => f.read<number>("herdr.pid"));
    expect((await f.start("listen", "--once", "--room", ROOM).done).code).toBe(
      0,
    );
    expect(listener.child.exitCode).toBeNull();
    expect(f.pings()).toBe(1);
    app.child.stdin.end();
    expect(await app.done).toMatchObject({ code: 0, stdout: "" });
    await eventually(() =>
      !existsSync(join(f.dir, "herdr.pid")) ? true : undefined,
    );
    expect(listener.child.exitCode).toBeNull();
    expect((await f.control("status")).state).toBe("observing");
    expect(hub.child.exitCode).toBeNull();
  });
}, 12_000);

test("status, call, once, an internal Codex wake and a managed listen never authorize", async () => {
  await fixture(async (f) => {
    expect((await f.start("status").done).code).toBe(0);
    expect(f.owner()).toBeUndefined();
    await bootPilot(f);
    expect((await f.start("call", "wait_for_messages", "{}").done).code).toBe(
      0,
    );
    expect((await f.start("listen", "--once", "--room", ROOM).done).code).toBe(
      0,
    );
    expect(f.read("hub-live.json")).toBeUndefined();
    f.start(
      "listen",
      `--codex-wake=aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee`,
      "--room",
      "fixture56789",
    );
    f.startWith(
      {
        DECO_CHAT_AGENT_ID: `a_${"a".repeat(32)}:${"b".repeat(32)}`,
        CLAUDE_CODE_SESSION_ID: "bbbbbbbb-bbbb-cccc-dddd-eeeeeeeeeeee",
      },
      "listen",
      "--room",
      ROOM,
    );
    await eventually(() => {
      const rows = Object.values(
        f.read<Record<string, { book: string }[]>>("hub-live.json") ?? {},
      ).flat();
      return rows.length === 2 ? true : undefined;
    });
    expect(f.pings()).toBe(0);
    expect(await f.control("status")).toEqual({
      pilot: true,
      state: "idle",
      managed_execution: false,
    });
  });
}, 12_000);

test("logout while OAuth is in flight discards that answer and cannot be reauthorized by delivery", async () => {
  await fixture(async (f) => {
    await bootPilot(f);
    let allow: (ok: boolean) => void = () => {};
    f.onPing(
      () =>
        new Promise((resolve) => {
          allow = resolve;
        }),
    );
    f.start("listen", "--room", ROOM);
    await eventually(() => (f.pings() === 1 ? true : undefined));
    expect((await f.start("logout").done).code).toBe(0);
    // Recreate the old file to simulate a late refresh of the same grant.
    f.save("session.json", f.session);
    allow(true);
    expect((await f.start("call", "wait_for_messages", "{}").done).code).toBe(
      0,
    );
    const owner = f.owner()!;
    await fetch(
      `http://127.0.0.1:${owner.port}/wait?book=${ROOM}&since=-1&agent=s_${"c".repeat(32)}&pid=${process.pid}`,
      {
        headers: { [HUB_TOKEN_HEADER]: owner.token },
      },
    );
    expect((await f.control("status")).state).toBe("idle");
    f.start("listen", "--room", "fixturestale1");
    await eventually(() => {
      const rows = Object.values(
        f.read<Record<string, { book: string }[]>>("hub-live.json") ?? {},
      ).flat();
      return rows.find((row) => row.book === "fixturestale1");
    });
    expect((await f.control("status")).state).toBe("idle");
    expect(f.pings()).toBe(1);
  });
}, 12_000);

test("grant refusal and switching accounts end the prior scope", async () => {
  await fixture(async (f) => {
    await bootPilot(f);
    f.onPing(() => false);
    f.start("listen", "--room", ROOM);
    expect((await f.waitFor("unavailable")).managed_execution).toBe(false);
    f.save("session.json", {
      ...f.session,
      access_token: "other@example.test:grant-b:fixture-other-secret",
    });
    await f.waitFor("idle");
    f.save("session.json", f.session);
    f.onPing(() => true);
    expect((await f.control("status")).state).toBe("idle");
    expect(f.pings()).toBe(1);
    f.start("listen", "--room", "fixture98765");
    await f.waitFor("observing");
    expect(f.pings()).toBe(2);
  });
}, 12_000);

test("authenticated hub rotation forgets the old probe and app quit keeps stdout silent", async () => {
  await fixture(async (f) => {
    const hub = await bootPilot(f);
    const old = f.owner()!;
    f.start("listen", "--room", ROOM);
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
  });
}, 12_000);

test("an occupied pilot port leaves the loopback communications hub available", async () => {
  await fixture(async (f) => {
    f.start("hub");
    const owner = await eventually(f.owner);
    expect(owner.port).not.toBe(f.port);
    expect(owner.pilotGeneration).toBeUndefined();
    expect((await f.start("listen", "--once", "--room", ROOM).done).code).toBe(
      0,
    );
    expect((await f.control("status")).state).toBe("unavailable");
    expect(f.pings()).toBe(0);
  });
}, 12_000);

test("an older hub keeps serving listen when it has no authenticated supervisor control", async () => {
  await fixture(async (f) => {
    let controls = 0;
    const hub = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(req) {
        if (new URL(req.url).pathname !== "/mcp") {
          controls++;
          return Response.json({ gen: 0, timeout: false });
        }
        const message = (await req.json()) as { id: number; method: string };
        return Response.json({
          jsonrpc: "2.0",
          id: message.id,
          result:
            message.method === "tools/list"
              ? { tools: [{ name: "wait_for_messages", inputSchema: {} }] }
              : {
                  content: [
                    {
                      type: "text",
                      text: JSON.stringify({
                        new: [
                          {
                            room_id: ROOM,
                            title: "Synthetic fixture",
                            new_messages: 1,
                          },
                        ],
                      }),
                    },
                  ],
                },
        });
      },
    });
    try {
      f.save("hub.json", {
        pid: process.pid,
        port: hub.port,
        token: "fixture-loopback-token",
        v: "1.10.1",
        socket: false,
      });
      const result = await f.start("listen", "--room", ROOM).done;
      expect(result.code).toBe(0);
      expect(result.stdout).toContain(ROOM);
      expect(controls).toBeGreaterThan(0);
      expect(f.pings()).toBe(0);
      expect(f.owner()?.port).toBe(hub.port);
    } finally {
      await hub.stop(true);
    }
  });
}, 12_000);

test("real hub scopes both transports and gives the probe only a readiness summary", async () => {
  await fixture(async (f) => {
    await bootPilot(f);
    f.start("listen", "--room", ROOM);
    expect(await f.waitFor("observing")).toMatchObject({
      desired: "unknown",
      managed_execution: false,
    });
    const socket = await eventually(() => [...f.sockets][0]);
    socket.send(
      JSON.stringify({ t: "desired", machine: MACHINE, agents: [], kill: [] }),
    );
    await eventually(async () =>
      (await f.control("status")).desired_source === "ws" ? true : undefined,
    );
    expect(await f.control("status")).toMatchObject({
      desired: "empty",
      desired_source: "ws",
    });
    socket.send(
      JSON.stringify({
        t: "desired",
        machine: MACHINE,
        agents: [],
        kill: [{ agent_id: `a_${"d".repeat(32)}`, epoch: 1 }],
      }),
    );
    await eventually(async () =>
      (await f.control("status")).desired === "present" ? true : undefined,
    );

    socket.close();
    await eventually(async () =>
      (await f.control("status")).desired === "unknown" ? true : undefined,
    );
    const args = JSON.stringify({
      machine: { id: MACHINE, name: "Synthetic fixture" },
    });
    const checkIn = () => f.start("call", "claude_rooms", args).done;
    f.onCheckIn(() => ({ desired_machine: MACHINE, desired: [] }));
    expect((await checkIn()).code).toBe(0);
    expect(await f.control("status")).toMatchObject({
      desired: "empty",
      desired_source: "http",
    });

    f.onCheckIn(() => ({ desired: [] }));
    expect((await checkIn()).code).toBe(0);
    expect(await f.control("status")).toMatchObject({ desired: "unknown" });

    let finish: ((result: unknown) => void) | undefined;
    f.onCheckIn(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const delayed = checkIn();
    const complete = await eventually(() => finish);
    f.save("session.json", { ...f.session, access_token: OTHER_TOKEN });
    expect((await f.control("status")).desired_source).toBeUndefined();
    await f.waitFor("idle");
    f.start("listen", "--room", "fixture67890");
    expect(await f.waitFor("observing")).toMatchObject({
      desired: "unknown",
      managed_execution: false,
    });
    complete({
      desired_machine: MACHINE,
      desired: [],
      kill: [{ agent_id: `a_${"d".repeat(32)}`, epoch: 1 }],
    });
    expect((await delayed).code).toBe(0);
    expect(await f.control("status")).toMatchObject({
      desired: "unknown",
      managed_execution: false,
    });
    expect(f.read("herdr.pid")).toBeUndefined();
    expect(existsSync(join(f.dir, "terminal-ops"))).toBe(false);
  });
}, 12_000);
