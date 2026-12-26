// The / menu of the room composer (web/features/composer/commands.ts): when it opens, how it filters, and when it stays closed.
import { describe, expect, test } from "bun:test";
import {
  COMMAND_KIND_ICON,
  COMMANDS,
  commandPicks,
} from "../web/features/composer/commands";

const ids = (
  text: string,
  caret: number,
  lang: "pt" | "en",
  scope?: { thread: string; status?: "todo" | "doing" | "review" | "done" },
): string[] | null =>
  commandPicks(text, caret, lang, scope)?.items.map((command) => command.id) ??
  null;

const thread = { thread: "epic1", status: "todo" as const };

describe("commandPicks", () => {
  test("recipes share stars-01 and thread actions share flag-01", () => {
    expect(
      COMMANDS.filter((command) => command.kind === "recipe").every(
        (command) => COMMAND_KIND_ICON[command.kind] === "stars-01",
      ),
    ).toBe(true);
    expect(
      COMMANDS.filter((command) => command.kind === "action").every(
        (command) => COMMAND_KIND_ICON[command.kind] === "flag-01",
      ),
    ).toBe(true);
  });

  test("/ at the caret lists both recipes in Portuguese and in English", () => {
    expect(ids("/", 1, "pt")).toEqual(["summary", "pending"]);
    expect(ids("/", 1, "en")).toEqual(["summary", "pending"]);
  });

  test("/ in a thread lists recipes and the statuses the thread is not in", () => {
    expect(ids("/", 1, "pt", thread)).toEqual([
      "summary",
      "pending",
      "doing",
      "review",
      "done",
    ]);
    expect(ids("/", 1, "en", { thread: "epic1", status: "done" })).toEqual([
      "summary",
      "pending",
      "todo",
      "doing",
      "review",
    ]);
  });

  test("status commands stay closed in the main thread", () => {
    expect(ids("/feita", 6, "pt")).toBeNull();
    expect(ids("/feita", 6, "pt", { thread: "main" })).toBeNull();
    expect(ids("/", 1, "pt", { thread: "main" })).toEqual([
      "summary",
      "pending",
    ]);
  });

  test("/re in Portuguese names summary, and in a thread also review", () => {
    expect(ids("/re", 3, "pt")).toEqual(["summary"]);
    expect(ids("/re", 3, "pt", thread)).toEqual(["summary", "review"]);
  });

  test("/feita in a thread names done", () => {
    expect(ids("/feita", 6, "pt", thread)).toEqual(["done"]);
    expect(ids("/done", 5, "en", thread)).toEqual(["done"]);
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
