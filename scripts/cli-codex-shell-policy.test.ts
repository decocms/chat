import { expect, test } from "bun:test";
import { codexShellArgs } from "../cli/codexShellPolicy";

test("the Codex launch keeps the user's allowlist and includes the room and agent variables", () => {
  const vars = { DECO_CHAT_ROOM: "room", DECO_CHAT_AGENT_ID: "agent" };
  expect(codexShellArgs(vars, ["PATH", "APP_*", "DECO_CHAT_ROOM"])).toEqual([
    "-c", 'shell_environment_policy.set.DECO_CHAT_ROOM="room"',
    "-c", 'shell_environment_policy.set.DECO_CHAT_AGENT_ID="agent"',
    "-c", 'shell_environment_policy.include_only=["PATH","APP_*","DECO_CHAT_ROOM","DECO_CHAT_AGENT_ID"]',
  ]);
  expect(codexShellArgs(vars, []).some((arg) => arg.includes("include_only"))).toBe(false);
});
