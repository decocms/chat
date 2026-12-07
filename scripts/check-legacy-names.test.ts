// The check of the old name (scripts/check-legacy-names.ts): the hits it finds.
import { expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { findHits, OLD_NAME } from "./check-legacy-names";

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
