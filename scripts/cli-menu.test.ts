// The runner's room-question fallback (cli/menu.ts): the question and options of a Claude Code menu on the screen.
import { expect, test } from "bun:test";
import { isCodexHookReview, menuOf } from "../cli/menu";

test("the Claude in Chrome site question: the text between the rules, then its options (Gimenes #6490)", () => {
  const screen = [
    "  Calling claude-in-chrome 3 times…",
    "",
    "────────────────────────────────────────",
    " Claude in Chrome wants to navigate on localhost:8799",
    "╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌",
    " http://localhost:8799/acme/demo-storefront/editor",
    "╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌",
    " ❯ 1. Allow",
    "   2. Allow all actions on localhost:8799 for this session",
    "   3. Deny (esc)",
    "[hc] only its screen: it is blocked; history is not scrolled in this state",
  ].join("\n");
  expect(menuOf(screen)).toEqual({
    question:
      "Claude in Chrome wants to navigate on localhost:8799 http://localhost:8799/acme/demo-storefront/editor",
    options: [
      "Allow",
      "Allow all actions on localhost:8799 for this session",
      "Deny (esc)",
    ],
    selected: 0,
  });
});

test("the Codex hooks review: its › cursor, the question above, the footer below (deco-chat-product, 01/12)", () => {
  const screen = [
    "",
    "  Hooks need review",
    "  12 hooks are new or changed.",
    "  Hooks can run outside the sandbox after you trust them.",
    "",
    "› 1. Review hooks",
    "  2. Trust all and continue",
    "  3. Continue without trusting (hooks won't run)",
    "",
    "  enter confirm · esc skip",
  ].join("\n");
  expect(isCodexHookReview(screen)).toBe(true);
  expect(isCodexHookReview(screen + "\n[hc] only its screen: it is blocked")).toBe(true);
  expect(isCodexHookReview(screen + "\n\n› Ask Codex to do anything", true)).toBe(false);
  expect(menuOf(screen)).toEqual({
    question:
      "Hooks need review 12 hooks are new or changed. Hooks can run outside the sandbox after you trust them.",
    options: [
      "Review hooks",
      "Trust all and continue",
      "Continue without trusting (hooks won't run)",
    ],
    selected: 0,
  });
});

test("hook review stays active while the startup hook browser is open", () => {
  const events = [
    "Hooks",
    "Lifecycle hooks from config and enabled plugins.",
    "› SessionStart        0/1 !",
    "t trust all · enter review · esc close",
  ].join("\n");
  const handlers = [
    "SessionStart hooks",
    "1 hook needs review before it can run.",
    "› test hook",
    "t trust · esc back",
  ].join("\n");
  expect(isCodexHookReview(events)).toBe(false);
  expect(isCodexHookReview(events, true)).toBe(true);
  expect(isCodexHookReview(handlers, true)).toBe(true);
  expect(isCodexHookReview(handlers + "\n› Ask Codex to do anything", true)).toBe(false);
});

test("the selected option is the row with the cursor", () => {
  const screen = ["Pick one", "  1. Alpha", "› 2. Beta", "  3. Gamma"].join("\n");
  expect(menuOf(screen)?.selected).toBe(1);
});

test("the Codex composer (› and text) is not a menu", () => {
  expect(menuOf("• Done.\n\n› Ask Codex to do anything\n\n  GPT · ~/Projects/chat")).toBeNull();
});

test("no menu, or a numbered list in the middle of a reply, is not a question", () => {
  expect(menuOf("⏺ Done.\n\n✻ Baked for 13s")).toBeNull();
  expect(menuOf("Steps:\n1. Build\n\n❯ ")).toBeNull();
});
