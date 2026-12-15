// `deco-chat listen` outlives its hub going away for a while (cli/hubGrace.ts). An update of the deco.chat app stops the
// hub with the app, swaps the bundle and opens it again; a listen that called the hub in between exited 75 ("The local
// deco-chat hub did not start") and its Claude stopped listening (Dex, Dec 2026). Here a real listen runs through a real
// hub (temp HOME, a stand-in deco.chat on loopback, never the person's setup); the hub is stopped and no new hub can
// start for ~20 s (the HOME is read-only, so hub.json can't be written), then it can again: the listen must still be
// running, and must print the news the stand-in has once a hub is back.
import { expect, test } from "bun:test";
import { spawn } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const ROOM = "abcdef123456";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

test(
  "listen waits for a hub that is replaced (an app update) instead of exiting 75",
  async () => {
    let news = false,
      waits = 0;
    const origin = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      async fetch(req) {
        const url = new URL(req.url);
        if (url.pathname !== "/mcp" || req.method !== "POST") return new Response("not here", { status: 404 });
        const m = (await req.json()) as { id?: number; method?: string; params?: { name?: string } };
        const answer = (result: unknown) => Response.json({ jsonrpc: "2.0", id: m.id ?? null, result });
        if (m.method === "tools/list")
          return answer({
            tools: [
              {
                name: "wait_for_messages",
                description: "",
                inputSchema: { type: "object", properties: { timeout_seconds: {}, room_id: {} } },
              },
            ],
          });
        if (m.method === "tools/call" && m.params?.name === "wait_for_messages") {
          waits++;
          if (!news) await sleep(300);
          const out = news ? { new: [{ room_id: ROOM, title: "Sala", new_messages: 1 }] } : {};
          return answer({ content: [{ type: "text", text: JSON.stringify(out) }] });
        }
        return answer({});
      },
    });
    const dir = mkdtempSync(join(tmpdir(), "deco-chat-listen-hub-"));
    const home = join(dir, "deco-chat");
    mkdirSync(home, { mode: 0o700 });
    // A fresh session (never a real token), and the CLI's own update and backfill marked done (no `maintain` child).
    writeFileSync(
      join(home, "session.json"),
      JSON.stringify({
        origin: `http://127.0.0.1:${origin.port}`,
        client_id: "test",
        access_token: "test-token",
        expires_at: Date.now() + 3600_000,
      }),
      { mode: 0o600 },
    );
    writeFileSync(join(home, "update.json"), JSON.stringify({ at: Date.now(), done: 1 }));
    writeFileSync(join(home, "backfill.json"), JSON.stringify({ at: Date.now(), done: 1 }));
    const env = {
      ...process.env,
      HOME: dir,
      DECO_CHAT_HOME: home,
      DECO_CHAT_NO_HUB: "1", // the hub carries calls but opens no socket: the listen long-polls through it
      DECO_CHAT_AGENT_ID: "",
      CODEX_THREAD_ID: "", // Keep listen in the foreground. In Codex it registers a detached listener and exits 0.
    };
    const hubPid = () => {
      try {
        return (JSON.parse(readFileSync(join(home, "hub.json"), "utf8")) as { pid: number }).pid;
      } catch {
        return 0;
      }
    };
    const hubs = new Set<number>();
    const listen = spawn(process.execPath, [join(ROOT, "cli", "deco-chat.ts"), "listen", "--room", ROOM], {
      cwd: dir,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    listen.stdout.on("data", (d) => (out += d));
    listen.stderr.on("data", (d) => (out += d));
    const exited = new Promise<number | null>((r) => listen.on("exit", (code) => r(code)));
    try {
      // It listens: its hub is up and it has asked deco.chat.
      for (let i = 0; i < 100 && !(hubPid() && waits > 0); i++) await sleep(100);
      const first = hubPid();
      expect(first).toBeGreaterThan(0);
      expect(waits).toBeGreaterThan(0);
      hubs.add(first);
      // The app update: the hub stops, and for a while no new one can start.
      chmodSync(home, 0o500);
      process.kill(first, "SIGTERM");
      await sleep(22_000);
      expect(listen.exitCode).toBeNull(); // before the fix: exited 75 after ~5 s
      // The new app is up: a hub can start again, and deco.chat has news for the room.
      chmodSync(home, 0o700);
      news = true;
      const code = await Promise.race([exited, sleep(60_000).then(() => "timeout" as const)]);
      if (hubPid()) hubs.add(hubPid());
      expect(code).toBe(0);
      expect(out).toContain(`room_id=${ROOM}`);
      expect(out).not.toContain("did not start");
    } finally {
      try {
        chmodSync(home, 0o700);
      } catch {}
      if (listen.exitCode === null) listen.kill("SIGKILL");
      const last = hubPid();
      if (last) hubs.add(last);
      for (const pid of hubs) if (alive(pid)) process.kill(pid, "SIGTERM");
      origin.stop(true);
      rmSync(dir, { recursive: true, force: true });
    }
  },
  120_000,
);
