// The / menu of the room composer (web/features/composer/commands.ts): when it opens, how it filters, and when it stays closed.
import { describe, expect, test } from "bun:test";
import { commandPicks } from "../web/features/composer/commands";

const ids = (
  text: string,
  caret: number,
  lang: "pt" | "en",
): string[] | null =>
  commandPicks(text, caret, lang)?.items.map((command) => command.id) ?? null;

describe("commandPicks", () => {
  test("/ at the caret lists both commands in Portuguese and in English", () => {
    expect(ids("/", 1, "pt")).toEqual(["summary", "pending"]);
    expect(ids("/", 1, "en")).toEqual(["summary", "pending"]);
  });

  test("/re in Portuguese names summary", () => {
    expect(ids("/re", 3, "pt")).toEqual(["summary"]);
  });

  test("/PENDÊNCIAS and /pend in Portuguese name pending", () => {
    expect(ids("/PENDÊNCIAS", "/PENDÊNCIAS".length, "pt")).toEqual(["pending"]);
    expect(ids("/pend", 5, "pt")).toEqual(["pending"]);
  });

  test("the other language's name only when yours finds nothing", () => {
    expect(ids("/summary", 8, "pt")).toEqual(["summary"]);
    expect(ids("/resumir", 8, "en")).toEqual(["summary"]);
  });

  test("/ with a space after it still opens when the caret is after the slash", () => {
    expect(ids("/ texto", 1, "pt")).toEqual(["summary", "pending"]);
  });

  test("the caret at the start of / is not a command", () => {
    expect(ids("/", 0, "pt")).toBeNull();
  });

  test("/usr/bin is a path, at the first character and at the end", () => {
    expect(ids("/usr/bin", 1, "pt")).toBeNull();
    expect(ids("/usr/bin", 8, "pt")).toBeNull();
  });

  test("text that is not a command at the start stays closed", () => {
    for (const text of [
      "oi /",
      " /",
      "src/book.ts",
      "//",
      "/xyz",
      "/привет",
      "",
    ])
      expect(ids(text, text.length, "pt")).toBeNull();
  });

  test("a space after the command closes the menu", () => {
    expect(ids("/resumir ", "/resumir ".length, "pt")).toBeNull();
    expect(ids("/resumir hoje", "/resumir hoje".length, "pt")).toBeNull();
  });
});
