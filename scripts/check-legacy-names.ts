// The old product name (before deco.chat, Nov 2026) is purged: no tracked or new file may contain it (in any case),
// in its text or in its path, with no exception. Stored data that must keep the old bytes builds them from
// shared/legacyProduct.ts without spelling the name (docs/workflow.md, "The old name").
//   bun scripts/check-legacy-names.ts
import { execFileSync } from "node:child_process";
import { join } from "node:path";

import { LEGACY_PRODUCT } from "../shared/legacyProduct";

/** The old product name, built without spelling it (shared/legacyProduct.ts). */
export const OLD_NAME = LEGACY_PRODUCT;

export type Hit = { file: string; line: number; text: string };

/** The tracked and new (not ignored) files whose path or text has the name. */
export function findHits(root: string, word = OLD_NAME): Hit[] {
  const git = (args: string[]) => {
    try {
      return execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 << 20 });
    } catch (error) {
      // git grep exits 1 when nothing matches.
      if ((error as { status?: number }).status === 1) return "";
      throw error;
    }
  };
  const hits: Hit[] = [];
  const deleted = new Set(git(["ls-files", "-z", "--deleted"]).split("\0").filter(Boolean));
  const files = git(["ls-files", "-z", "--cached", "--others", "--exclude-standard"]).split("\0").filter((f) => f && !deleted.has(f));
  const lower = word.toLowerCase();
  for (const file of files) if (file.toLowerCase().includes(lower)) hits.push({ file, line: 0, text: "(path)" });
  for (const row of git(["grep", "--untracked", "-z", "-n", "-i", "-I", "-F", "-e", word]).split("\n")) {
    const [file, line, ...text] = row.split("\0");
    if (file && line && !deleted.has(file)) hits.push({ file, line: Number(line), text: text.join("\0").trim().slice(0, 160) });
  }
  return hits;
}

if (import.meta.main) {
  const hits = findHits(join(import.meta.dir, ".."));
  for (const h of hits) console.error(`${h.file}${h.line ? `:${h.line}` : ""}: ${h.text}`);
  if (hits.length) {
    console.error(`\n${hits.length} old name(s). Use the deco.chat name (docs/workflow.md, "The old name").`);
    process.exit(1);
  }
  console.log("old name: none");
}
