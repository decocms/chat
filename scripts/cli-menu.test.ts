// The runner's room-question fallback (cli/menu.ts): the question and options of a Claude Code menu on the screen.
import { expect, test } from "bun:test";
import { menuOf, screenTail } from "../cli/menu";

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

test("screenTail: the last text lines of a screen, without box rules or blanks, at most 300 characters", () => {
  const screen = "PS C:\\Users\\me> claude\n╭──────────╮\n│ Do you trust the files in this folder? │\n│                                        │\n│ ❯ 1. Yes, proceed                      │\n│   2. No, exit                          │\n╰──────────╯\n\n";
  expect(screenTail(screen)).toBe("PS C:\\Users\\me> claude / Do you trust the files in this folder? / ❯ 1. Yes, proceed / 2. No, exit");
  expect(screenTail("")).toBe("");
  expect(screenTail(`${"x".repeat(400)}\nlast`).length).toBe(300);
  expect(screenTail(`${"x".repeat(400)}\nlast`).endsWith("last")).toBe(true);
});
