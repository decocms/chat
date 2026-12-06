// The deco-chat hooks in ~/.codex/hooks.json (cli/codexHooks.ts): the person's hooks stay where they are, and a
// second merge changes nothing (a new definition would make Codex ask for a review again).
import { expect, test } from "bun:test";
import { mergeCodexHooks } from "../cli/codexHooks";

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
  const old = { hooks: [{ type: "command", command: "deco-chat hook stop-listen", timeout: 1 }] };
  const events = JSON.parse(mergeCodexHooks(JSON.stringify({ hooks: { Stop: [old, mine] } }))!).hooks;
  expect(events.Stop).toHaveLength(2);
  expect(events.Stop[0]).toEqual(mine);
  expect(events.Stop[1].hooks[0].timeout).toBe(10);
  expect(JSON.parse(mergeCodexHooks(null)!).hooks.Stop).toHaveLength(1);
});

test("a file that is not JSON is not overwritten", () => {
  expect(() => mergeCodexHooks("{ not json")).toThrow();
});
