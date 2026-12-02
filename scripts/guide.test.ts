// The guide room's content (src/guide.ts): docs/guide.md split into the home (the room's doc) and one chapter per
// "# " heading; a heading inside a code block is not a chapter; the version changes with the text.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { parseGuide } from "../src/guide";

test("home before the first heading, one chapter per heading, code fences respected", () => {
  const g = parseGuide("<!-- note -->\nHome text\n\n# Primeiros passos\nA\n```\n# not a chapter\n```\n# Salas e épicos\nB");
  expect(g.home).toBe("Home text");
  expect(g.chapters.map((c) => [c.slug, c.title])).toEqual([["primeiros-passos", "Primeiros passos"], ["salas-e-epicos", "Salas e épicos"]]);
  expect(g.chapters[0]!.md).toContain("# not a chapter");
  expect(parseGuide("x").v).not.toBe(parseGuide("y").v);
});

test("the repo's guide has a home and chapters, and no task checklist (it would become tasks)", () => {
  const g = parseGuide(readFileSync(new URL("../docs/guide.md", import.meta.url), "utf8"));
  expect(g.home.length).toBeGreaterThan(100);
  expect(g.chapters.length).toBeGreaterThanOrEqual(3);
  expect(new Set(g.chapters.map((c) => c.slug)).size).toBe(g.chapters.length);
  for (const c of g.chapters) expect(c.md).not.toMatch(/^\s*- \[[ x]\]|^## Tarefas/m);
});
