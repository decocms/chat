// The in-app connect prompt (web/features/welcome/prompt.ts): its listen command names the room by its bare id. With no
// --room, listen from an unlinked folder waits on no room, and the session never becomes the person's agent there.
import { describe, expect, test } from "bun:test";
import { connectPrompt } from "../web/features/agents/model";
import { inAppPrompt } from "../web/features/welcome/prompt";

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
});

test("the prompt of Adicionar agent points at llms.txt and the open room", () => {
  expect(connectPrompt(facts.origin, "aaaaaaaaaaaa")).toBe(
    "Read https://chat.example/llms.txt and set up deco.chat for this project. Room: https://chat.example/b/aaaaaaaaaaaa",
  );
});
