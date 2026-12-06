// The guide's content (shared/guide.ts): docs/guide.md split into the home (the virtual room's doc) and one chapter
// per "# " heading; a heading inside a code block is not a chapter.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { parseGuide } from "../shared/guide";

test("home before the first heading, one chapter per heading, code fences respected", () => {
  const g = parseGuide("<!-- note -->\nHome text\n\n# Primeiros passos\nA\n```\n# not a chapter\n```\n# Salas e épicos\nB");
  expect(g.home).toBe("Home text");
  expect(g.chapters.map((c) => [c.slug, c.title])).toEqual([["primeiros-passos", "Primeiros passos"], ["salas-e-epicos", "Salas e épicos"]]);
  expect(g.chapters[0]!.md).toContain("# not a chapter");
});

test("the repo's guide has a home and chapters with unique slugs", () => {
  const g = parseGuide(readFileSync(new URL("../docs/guide.md", import.meta.url), "utf8"));
  expect(g.home.length).toBeGreaterThan(100);
  expect(g.chapters.length).toBeGreaterThanOrEqual(3);
  expect(new Set(g.chapters.map((c) => c.slug)).size).toBe(g.chapters.length);
});
