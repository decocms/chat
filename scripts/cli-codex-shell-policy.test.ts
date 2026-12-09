import { expect, test } from "bun:test";
import { CODEX_LAUNCH_ARGS, codexDaemonArgs, codexShellArgs } from "../cli/codexShellPolicy";

test("the Codex launch keeps the user's allowlist and includes the room and agent variables", () => {
  const vars = { DECO_CHAT_ROOM: "room", DECO_CHAT_AGENT_ID: "agent" };
  expect(codexShellArgs(vars, ["PATH", "APP_*", "DECO_CHAT_ROOM"])).toEqual([
    "-c", 'shell_environment_policy.set.DECO_CHAT_ROOM="room"',
    "-c", 'shell_environment_policy.set.DECO_CHAT_AGENT_ID="agent"',
    "-c", 'shell_environment_policy.include_only=["PATH","APP_*","DECO_CHAT_ROOM","DECO_CHAT_AGENT_ID"]',
  ]);
  expect(codexShellArgs(vars, []).some((arg) => arg.includes("include_only"))).toBe(false);
});

test("the runner's Codex runs without the shared app-server daemon when it can (its commands keep the agent's env)", () => {
  const help = "Options:\n      --no-daemon\n          Run without the shared background server, even if it is already running\n";
  expect(codexDaemonArgs(help)).toEqual(["--no-daemon"]);
  // An older Codex refuses an unknown flag: none then.
  expect(codexDaemonArgs("Options:\n      --remote <ADDR>\n")).toEqual([]);
  expect(codexDaemonArgs("")).toEqual([]);
});

test("the runner's Codex skips the update screen", () => {
  expect(CODEX_LAUNCH_ARGS).toEqual(["-c", "check_for_update_on_startup=false"]);
});
