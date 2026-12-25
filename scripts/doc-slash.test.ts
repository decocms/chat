import { describe, expect, test } from "bun:test";
import {
  applySlash,
  filterSlash,
  slashInsert,
  slashRange,
} from "../web/features/documents/slash";

describe("slash", () => {
  test("opens only after spaces at the start of the line", () => {
    expect(slashRange("/", 1)).toEqual({ from: 0, query: "" });
    expect(slashRange("  /ti", 5)).toEqual({ from: 2, query: "ti" });
    expect(slashRange("e/ou", 4)).toBeNull();
    expect(slashRange("https://x.test", 14)).toBeNull();
    expect(slashRange(" /", 1)).toBeNull();
  });
  test("filters without case or accents", () => {
    expect(filterSlash("")).toHaveLength(7);
    expect(filterSlash("lista")).toEqual(["list"]);
    expect(filterSlash("TITULO")).toEqual(["title"]);
    expect(filterSlash("titulo")).toEqual(["title"]);
    expect(filterSlash("ti")).toEqual(["title"]);
    expect(filterSlash("sub")).toEqual(["subtitle"]);
    expect(filterSlash("codigo")).toEqual(["code"]);
    expect(filterSlash("title")).toEqual(["title"]);
    expect(filterSlash("zzz")).toEqual([]);
  });
  test("inserts the block and puts the cursor at the writing place", () => {
    expect(slashInsert("title")).toEqual({ text: "# ", cursor: 2 });
    expect(applySlash("/ti", 3, "title")).toEqual({ text: "# ", cursor: 2 });
    expect(applySlash("  /", 3, "list")).toEqual({ text: "  - ", cursor: 4 });
    const table = slashInsert("table");
    expect(table.text).toBe("|  |  |\n| --- | --- |\n|  |  |");
    expect(table.cursor).toBe(2);
    const code = slashInsert("code");
    expect(code.text).toBe("```\n\n```");
    expect(code.cursor).toBe(4);
  });
});
