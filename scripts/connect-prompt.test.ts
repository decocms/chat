// The in-app connect prompt (web/features/welcome/prompt.ts): its listen command names the room by its bare id. With no
// --room, listen from an unlinked folder waits on no room, and the session never becomes the person's agent there.
import { describe, expect, test } from "bun:test";
import { readProgress, WELCOME_AGENTS } from "../web/features/welcome/model";
import { inAppPrompt, welcomePrompt } from "../web/features/welcome/prompt";

const facts = { origin: "https://chat.example", email: "ana@example.com" };

describe.each(["pt", "en"] as const)("inAppPrompt %s", (lang) => {
  test("the listen command has --room with the bare id", () => {
    const text = inAppPrompt(lang, { ...facts, roomId: "aaaaaaaaaaaa" });
    expect(text).toContain("`deco-chat listen --room aaaaaaaaaaaa --model ");
    expect(text).toContain("https://chat.example/b/aaaaaaaaaaaa:");
    expect(text).not.toContain("listen --model");
  });

  test("with no room, listen has no --room", () => {
    const text = inAppPrompt(lang, facts);
    expect(text).toContain("`deco-chat listen --model ");
    expect(text).not.toContain("--room");
  });

  test("each agent gets only its own setup", () => {
    const of = (agent: (typeof WELCOME_AGENTS)[number]) =>
      welcomePrompt(agent, lang, { ...facts, name: "Ana" });
    expect(of("opencode")).toContain("doctor --fix=opencode-skill");
    expect(of("opencode")).not.toMatch(/codex|claude plugin|ChatGPT/i);
    expect(of("codex")).toContain("codex plugin add");
    expect(of("codex")).toContain("sandbox");
    expect(of("codex")).not.toMatch(/claude plugin|claude\.ai\/install|opencode/i);
    expect(of("claude")).toContain("claude plugin install");
    expect(of("claude")).not.toMatch(/codex|opencode/i);
    // Only the plugin comes from GitHub.
    expect(of("opencode")).not.toMatch(/\bgit\b/);
    for (const agent of ["claude", "codex"] as const)
      expect(of(agent)).toContain("Git.Git");
  });
});

test("the pick kept in the browser is one of the agents, else none", () => {
  for (const pick of WELCOME_AGENTS)
    expect(readProgress(JSON.stringify({ pick })).pick).toBe(pick);
  expect(readProgress('{"pick":"gemini"}').pick).toBeNull();
});
