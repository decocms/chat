// The plugin's PreToolUse hook (claude-plugin/hooks/allow-cli.mjs): it approves a deco-chat call in Claude Code and
// says nothing in Codex, which refuses permissionDecision "allow" (deco.chat desktop room, 02/12).
import { expect, test } from "bun:test";
import { decision, inCodex } from "../claude-plugin/hooks/allow-cli.mjs";

const call = { tool_name: "Bash", tool_input: { command: "deco-chat call read_room --model 'gpt-6.2-sol'" } };

test("Claude Code: a deco-chat call is approved", () => {
  const out = decision({ ...call, transcript_path: "/Users/x/.claude/projects/-Users-x/0d66e626.jsonl" });
  expect(out?.hookSpecificOutput.permissionDecision).toBe("allow");
});

test("Codex: the same call gets no output", () => {
  const j = { ...call, transcript_path: "/Users/x/.codex/sessions/2026/12/02/rollout-2026-12-02T00-32-15-01a234cf.jsonl" };
  expect(inCodex(j)).toBe(true);
  expect(decision(j)).toBeNull();
});

test("Codex on Windows also gets no hook output", () => {
  const j = { ...call, transcript_path: "C:\\Users\\x\\.codex\\sessions\\rollout-test.jsonl" };
  expect(inCodex(j)).toBe(true);
  expect(decision(j)).toBeNull();
});

test("another command gets no output", () => {
  expect(decision({ tool_name: "Bash", tool_input: { command: "rm -rf x" } })).toBeNull();
});
