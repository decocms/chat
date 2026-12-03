// `deco-chat watch --app` (cli/appCore.ts): no menu; it ends when the app does (stdin ends) or says quit.
import { expect, test } from "bun:test";
import { spawn } from "node:child_process";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { appCore, isQuit } from "../cli/appCore";

const ROOT = join(import.meta.dir, "..");

test("a quit line ends it once; other lines and clicks are ignored", () => {
  const input = new PassThrough();
  let quits = 0;
  appCore(input, () => quits++);
  input.write('{"click":"open"}\n{"menu":[]}\nnot json\n');
  expect(quits).toBe(0);
  input.write('{"cli');
  input.write('ck":"quit"}\n');
  expect(quits).toBe(1);
  input.end();
  input.destroy();
  expect(quits).toBe(1);
});

test("stdin ending (the app quit or died) ends it", async () => {
  const input = new PassThrough();
  let quits = 0;
  appCore(input, () => quits++);
  input.write('{"click":"check"}\n');
  input.end();
  input.resume();
  await new Promise((r) => setTimeout(r, 10));
  expect(quits).toBe(1);
});

test("a stream error ends it", () => {
  const input = new PassThrough();
  let quits = 0;
  appCore(input, () => quits++);
  input.emit("error", new Error("EPIPE"));
  expect(quits).toBe(1);
});

test("isQuit: only the quit click", () => {
  expect(isQuit('{"click":"quit"}')).toBe(true);
  expect(isQuit('{"click":"open"}')).toBe(false);
  expect(isQuit("null")).toBe(false);
  expect(isQuit("quit")).toBe(false);
});

// A real process on a real pipe: when the parent's end of its stdin closes, it exits (what keeps `watch --app` from
// outliving the app).
test("a process on appCore exits when its stdin pipe closes", async () => {
  const child = spawn(process.execPath, ["-e", `import { appCore } from ${JSON.stringify(join(ROOT, "cli", "appCore.ts"))}; appCore(process.stdin, () => process.exit(7)); setInterval(() => {}, 1000);`], { stdio: ["pipe", "ignore", "inherit"] });
  const code = new Promise<number | null>((r) => child.on("exit", r));
  child.stdin.write('{"click":"open"}\n');
  await new Promise((r) => setTimeout(r, 300));
  expect(child.exitCode).toBeNull(); // still up while the app is
  child.stdin.end();
  const timeout = setTimeout(() => child.kill("SIGKILL"), 10_000);
  expect(await code).toBe(7);
  clearTimeout(timeout);
});

// chat-desktop's capability probe: `deco-chat help watch` names --app (an older CLI's doesn't: the app runs --menu).
test("the watch help names --app", async () => {
  const child = spawn(process.execPath, [join(ROOT, "cli", "deco-chat.ts"), "help", "watch"], { stdio: ["ignore", "pipe", "inherit"], env: { ...process.env, DECO_CHAT_HOME: "/nonexistent-deco-chat-home" } });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  const code = await new Promise<number | null>((r) => child.on("exit", r));
  expect(code).toBe(0);
  expect(out).toContain("deco-chat watch [--verbose] [--json] [--app]");
  expect(out).toContain("--app");
});

// `deco-chat watch --app` itself (and --menu, its old name: an app before 1.11.x runs it), with a stand-in hc, a temp
// HOME and no claude on PATH (never the person's setup): nothing on stdout (no menu), up while its stdin is open, exit 0
// and its runner stopped when the stdin closes.
test.each(["--app", "--menu"])("watch %s: no stdout, ends with its stdin and stops the runner", async (mode) => {
  const { mkdtempSync, writeFileSync, chmodSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { dirname } = await import("node:path");
  const dir = mkdtempSync(join(tmpdir(), "deco-watch-app-"));
  const hc = join(dir, "hc");
  writeFileSync(hc, "#!/bin/sh\nexit 0\n");
  chmodSync(hc, 0o755);
  const env = { HOME: dir, DECO_CHAT_HOME: join(dir, ".deco-chat"), DECO_CHAT_HC: hc, DECO_CHAT_ORIGIN: "http://127.0.0.1:9", PATH: `${dirname(process.execPath)}:/usr/bin:/bin`, LANG: "C" };
  const child = spawn(process.execPath, [join(ROOT, "cli", "deco-chat.ts"), "watch", mode], { stdio: ["pipe", "pipe", "pipe"], env });
  let out = "", err = "";
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (err += d));
  const code = new Promise<number | null>((r) => child.on("exit", r));
  const deadline = Date.now() + 10_000;
  while (!/runner started/.test(err) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100));
  const runner = Number(err.match(/runner started\s.*pid=(\d+)/)?.[1]);
  try {
    expect(runner).toBeGreaterThan(0);
    expect(child.exitCode).toBeNull();
    child.stdin.end();
    const killer = setTimeout(() => child.kill("SIGKILL"), 10_000);
    expect(await code).toBe(0);
    clearTimeout(killer);
    expect(out).toBe("");
    let alive = true;
    for (let i = 0; i < 50 && alive; i++) {
      try { process.kill(runner, 0); await new Promise((r) => setTimeout(r, 100)); } catch { alive = false; }
    }
    expect(alive).toBe(false);
  } finally {
    child.kill("SIGKILL");
    if (runner > 0) try { process.kill(runner, "SIGKILL"); } catch {}
    // the runner's hub runs on its own (detached, as for a person): stop this test's one
    try {
      const { readFileSync } = await import("node:fs");
      const hub = Number(JSON.parse(readFileSync(join(dir, ".deco-chat", "hub.json"), "utf8")).pid);
      if (hub > 0) process.kill(hub, "SIGKILL");
    } catch {}
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);
