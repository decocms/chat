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
  expect(out).toContain("deco-chat watch [--verbose] [--json] [--menu | --app]");
  expect(out).toContain("--app");
});
