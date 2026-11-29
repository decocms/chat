// The allowlist check of the old name (scripts/check-legacy-names.ts): its path patterns, the hits it refuses, and the
// entries that allow nothing.
import { expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { OLD_NAME } from "../shared/legacy";
import { audit, findHits, pattern } from "./check-legacy-names";

test("a pattern is a file, a folder (dir/), one name part (*) or any folders (**)", () => {
  expect(pattern("src/legacy.ts").test("src/legacy.ts")).toBe(true);
  expect(pattern("src/legacy.ts").test("src/legacyXts")).toBe(false);
  expect(pattern("stub/").test("stub/commands/a.md")).toBe(true);
  expect(pattern("stub/").test("stubs/a.md")).toBe(false);
  expect(pattern("scripts/legacy*.test.ts").test("scripts/legacy-cli.test.ts")).toBe(true);
  expect(pattern("scripts/legacy*.test.ts").test("scripts/x/legacy.test.ts")).toBe(false);
  expect(pattern("a/**/b.md").test("a/x/y/b.md")).toBe(true);
});

test("a hit outside the allowlist fails, and an entry that allows nothing is reported", () => {
  const hits = [
    { file: "src/legacy.ts", line: 3, text: "x" },
    { file: "src/agent.ts", line: 9, text: "y" },
    { file: "stub/a.md", line: 0, text: "(path)" },
  ];
  const allow = [
    { path: "src/legacy.ts", reason: "module" },
    { path: "stub/", reason: "stub" },
    { path: "gone.ts", reason: "old" },
  ];
  const { bad, unused } = audit(hits, allow);
  expect(bad).toEqual([{ file: "src/agent.ts", line: 9, text: "y" }]);
  expect(unused).toEqual([{ path: "gone.ts", reason: "old" }]);
});

test("the hits are the text (in any case) and the paths of tracked and new files", () => {
  const root = mkdtempSync(join(tmpdir(), "legacy-names-"));
  execFileSync("git", ["init", "-q"], { cwd: root });
  writeFileSync(join(root, "a.ts"), `const x = 1;\n// ${OLD_NAME.toUpperCase()} here\n`);
  writeFileSync(join(root, `${OLD_NAME}.txt`), "clean\n");
  writeFileSync(join(root, "b.ts"), "clean\n");
  writeFileSync(join(root, ".gitignore"), "ignored.ts\n");
  writeFileSync(join(root, "ignored.ts"), OLD_NAME);
  execFileSync("git", ["add", "a.ts", ".gitignore"], { cwd: root });
  const hits = findHits(root).sort((x, y) => x.file.localeCompare(y.file));
  expect(hits).toEqual([
    { file: "a.ts", line: 2, text: `// ${OLD_NAME.toUpperCase()} here` },
    { file: `${OLD_NAME}.txt`, line: 0, text: "(path)" },
  ]);
});
