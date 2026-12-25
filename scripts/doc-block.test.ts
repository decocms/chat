import { describe, expect, test } from "bun:test";
import {
  applyBlock,
  lineKind,
  sharedKind,
  transformSelection,
} from "../web/features/documents/block";

describe("block", () => {
  test("reads the block of a Markdown line", () => {
    expect(lineKind("# Título")).toBe("title");
    expect(lineKind("## Sub")).toBe("subtitle");
    expect(lineKind("- item")).toBe("list");
    expect(lineKind("> cita")).toBe("quote");
    expect(lineKind("parágrafo")).toBe("text");
    expect(lineKind("")).toBeNull();
  });
  test("changes a title into a subtitle and back", () => {
    expect(applyBlock("# Título", "subtitle")).toBe("## Título");
    expect(applyBlock("## Título", "title")).toBe("# Título");
    expect(applyBlock("# Título", "text")).toBe("Título");
    expect(applyBlock("Título", "list")).toBe("- Título");
    expect(applyBlock("- Título", "quote")).toBe("> Título");
  });
  test("keeps the indent and transforms each selected line", () => {
    expect(transformSelection("# Um\n# Dois", "subtitle")).toBe(
      "## Um\n## Dois",
    );
    expect(transformSelection("  # Um", "text")).toBe("  Um");
    expect(sharedKind(["# Um", "# Dois"])).toBe("title");
    expect(sharedKind(["# Um", "Dois"])).toBeNull();
  });
  test("wraps the selection in a code fence", () => {
    expect(transformSelection("const x = 1;", "code")).toBe(
      "```\nconst x = 1;\n```",
    );
    expect(transformSelection("```\nconst x = 1;\n```", "code")).toBe(
      "const x = 1;",
    );
  });
});
