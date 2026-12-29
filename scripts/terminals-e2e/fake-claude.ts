// A stand-in for Claude Code in scripts/terminals-e2e/run.ts, compiled to one program named `claude`. It logs each start
// and end to $FAKE_CLAUDE_LOG (NDJSON), keeps a transcript so the runner can resume it, echoes each line it gets, and
// ends on /exit.
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const args = process.argv.slice(2);
const note = (event: string, more: Record<string, unknown> = {}) =>
  appendFileSync(process.env.FAKE_CLAUDE_LOG!, `${JSON.stringify({ event, pid: process.pid, ...more })}\n`);
if (args[0] === "--version") {
  console.log("2.1.99 (Claude Code)");
  process.exit(0);
}
if (args[0] === "auth") {
  console.log('{"loggedIn": true}');
  process.exit(0);
}
if (args[0] === "plugin") process.exit(0);
const after = (flag: string) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
const session = after("--resume") ?? after("--session-id") ?? "none";
// The test's home: hc on Windows gives its programs the USERPROFILE of the logged-in person.
const dir = join(process.env.HOME || homedir(), ".claude", "projects", process.cwd().replace(/[^a-zA-Z0-9]/g, "-"));
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, `${session}.jsonl`), "{}\n");
note("start", {
  tty: !!process.stdin.isTTY && !!process.stdout.isTTY,
  resumed: args.includes("--resume"),
  session,
  profile: homedir(),
  room: process.env.DECO_CHAT_ROOM ?? null,
  token: !!process.env.DECO_CHAT_AGENT_ID,
});
console.log(`fake claude ${process.env.DECO_CHAT_ROOM ?? "no-room"}`);
if (process.stdin.isTTY) process.stdin.setRawMode(true);
let line = "";
process.stdin.on("data", (d: Buffer) => {
  for (const c of d.toString("utf8").replace(/\x1b\[20[01]~/g, "")) {
    if (c !== "\r" && c !== "\n") {
      line += c;
      continue;
    }
    const said = line;
    line = "";
    if (said.endsWith("/exit")) {
      note("exit");
      process.exit(0);
    }
    console.log(`\r\nyou said ${said}\r`);
  }
});
for (const signal of ["SIGHUP", "SIGTERM", "SIGINT"] as const)
  process.on(signal, () => {
    note("signal", { signal });
    process.exit(1);
  });
setInterval(() => {}, 60_000);
