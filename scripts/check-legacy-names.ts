// The old product name (shared/legacy.ts, OLD_NAME) only where it must be: the legacy module of each side, their
// tests, and the few files in scripts/data/legacy-names-allowlist.json, each with its reason. The check fails on the
// name (in any case) in another tracked or new file, or in its path, and on an allowlist entry that matches no file
// with the name, so the list stays small (docs/workflow.md, "Old names").
//   bun scripts/check-legacy-names.ts
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { OLD_NAME } from "../shared/legacy";

export type Entry = { path: string; reason: string };
export type Hit = { file: string; line: number; text: string };

/** A path pattern of the allowlist: `dir/` is that folder, `*` is a part of one name, `**` any folders. */
export function pattern(path: string): RegExp {
  const glob = path.endsWith("/") ? `${path}**` : path;
  const re = glob
    .split("**")
    .map((part) =>
      part
        .split("*")
        .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
        .join("[^/]*"),
    )
    .join(".*");
  return new RegExp(`^${re}$`);
}

/** The hits outside the allowlist, and the entries that allow no hit. */
export function audit(hits: Hit[], allow: Entry[]) {
  const patterns = allow.map((e) => ({ e, re: pattern(e.path) }));
  const used = new Set<Entry>();
  const bad: Hit[] = [];
  for (const hit of hits) {
    const by = patterns.filter((p) => p.re.test(hit.file));
    for (const p of by) used.add(p.e);
    if (!by.length) bad.push(hit);
  }
  return { bad, unused: allow.filter((e) => !used.has(e)) };
}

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
  const root = join(import.meta.dir, "..");
  const list = "scripts/data/legacy-names-allowlist.json";
  const allow = (JSON.parse(readFileSync(join(root, list), "utf8")) as { allow: Entry[] }).allow;
  const { bad, unused } = audit(findHits(root), allow);
  for (const h of bad) console.error(`${h.file}${h.line ? `:${h.line}` : ""}: ${h.text}`);
  for (const e of unused) console.error(`${list}: "${e.path}" matches no file with the old name: remove it`);
  if (bad.length)
    console.error(
      `\n${bad.length} old name(s) outside the legacy modules. Use the names and helpers of the legacy module of that side (docs/workflow.md, "Old names").`,
    );
  if (bad.length || unused.length) process.exit(1);
  console.log(`legacy names: only in the ${allow.length} allowed places`);
}
