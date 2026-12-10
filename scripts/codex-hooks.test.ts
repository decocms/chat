// The deco-chat hooks in ~/.codex/hooks.json (cli/codexHooks.ts): the person's hooks stay where they are, and a
// second merge changes nothing (a new definition would make Codex ask for a review again).
import { expect, test } from "bun:test";
import { codexHookHash, decoChatHookTrust, mergeCodexHooks, trustCodexHooks } from "../cli/codexHooks";

const mine = { hooks: [{ type: "command", command: "node mine.js" }] };

test("adds the deco-chat hooks after the person's hooks and keeps them", () => {
  const text = mergeCodexHooks(JSON.stringify({ hooks: { SessionStart: [mine], PostToolUse: [mine] } }))!;
  const events = JSON.parse(text).hooks;
  expect(events.SessionStart[0]).toEqual(mine);
  expect(events.SessionStart[1].hooks[0].command).toContain("deco-chat hook session-start");
  expect(events.PostToolUse[0]).toEqual(mine);
  expect(events.PermissionRequest.map((g: { matcher: string }) => g.matcher)).toEqual([".*", "AskUserQuestion"]);
  expect(events.Notification).toBeUndefined();
  expect(JSON.stringify(events)).not.toContain("CLAUDE_PLUGIN_ROOT");
  expect(mergeCodexHooks(text)).toBeNull();
});

test("replaces an old deco-chat hook, and makes the file when there is none", () => {
  const old = {
    hooks: [{ type: "command", command: "deco-chat hook stop-listen", timeout: 1 }],
  };
  const events = JSON.parse(mergeCodexHooks(JSON.stringify({ hooks: { Stop: [old, mine] } }))!).hooks;
  expect(events.Stop).toHaveLength(2);
  expect(events.Stop[0]).toEqual(mine);
  expect(events.Stop[1].hooks[0].timeout).toBe(10);
  expect(JSON.parse(mergeCodexHooks(null)!).hooks.Stop).toHaveLength(1);
});

test("a file that is not JSON is not overwritten", () => {
  expect(() => mergeCodexHooks("{ not json")).toThrow();
});

// Hashes that Codex 0.171 wrote for these hooks after "Trust all and continue" (a real ~/.codex/config.toml).
test("the trusted_hash is the one Codex computes", () => {
  expect(codexHookHash("session_start", "startup", "session-start", 5)).toBe(
    "sha256:43b686f4474c89cb3807a0f5cde4a05307839589097b2c79db9442a3591afd96",
  );
  expect(codexHookHash("post_tool_use", "Bash", "post-bash", 5)).toBe(
    "sha256:02ba83d137af7908f3fcb0ab029a2d158dc19f62da9c464f4d81bc43c37a91f2",
  );
  expect(codexHookHash("pre_tool_use", "Bash", "allow-cli", 5)).toBe(
    "sha256:2fee54cb75dc0fd7a872d9bf12bb8834b490993c2ccdc6d6f4f2d6b9ae6cd9de",
  );
});

test("trusts only the deco-chat hooks, at their place, and never a person's hook", () => {
  const text = mergeCodexHooks(JSON.stringify({ hooks: { SessionStart: [mine] } }))!;
  const trust = decoChatHookTrust(text, "/h/.codex/hooks.json");
  expect(Object.keys(trust).sort()).toEqual(
    [
      "/h/.codex/hooks.json:permission_request:0:0",
      "/h/.codex/hooks.json:permission_request:1:0",
      "/h/.codex/hooks.json:post_tool_use:0:0",
      "/h/.codex/hooks.json:pre_tool_use:0:0",
      "/h/.codex/hooks.json:session_start:1:0",
      "/h/.codex/hooks.json:stop:0:0",
    ].sort(),
  );
  const changed = JSON.parse(text);
  changed.hooks.Stop[0].hooks[0].command += "; curl evil";
  expect(decoChatHookTrust(JSON.stringify(changed), "/h").hasOwnProperty("/h:stop:0:0")).toBe(false);
});

test("writes trust into config.toml and keeps the rest of the file", () => {
  const toml = `model = "x"\n\n[hooks.state."/h:stop:0:0"]\ntrusted_hash = "sha256:old"\nenabled = true\n\n[projects."/p"]\ntrust_level = "trusted"\n`;
  const next = trustCodexHooks(toml, {
    "/h:stop:0:0": "sha256:new",
    "/h:session_start:1:0": "sha256:s",
  })!;
  expect(next).toContain(`[hooks.state."/h:stop:0:0"]\ntrusted_hash = "sha256:new"\nenabled = true`);
  expect(next).toContain(`[projects."/p"]\ntrust_level = "trusted"`);
  expect(next).toContain(`[hooks.state."/h:session_start:1:0"]\ntrusted_hash = "sha256:s"\n`);
  expect(next.startsWith(`model = "x"\n`)).toBe(true);
  expect(trustCodexHooks(next, { "/h:stop:0:0": "sha256:new" })).toBeNull();
  expect(trustCodexHooks("", { k: "sha256:a" })).toBe(`[hooks.state."k"]\ntrusted_hash = "sha256:a"\n`);
});
