// Mention regexes live only in shared/refs (refs plan, PR 1): a regex that reads `@tag` anywhere else is a second
// grammar that drifts from the first. Fails on one in src/, shared/, web/ or cli/ outside shared/refs/ (web/build/
// reads npm scopes, `@scope/name`, not mentions). A mention link's regex (`[@label](url)`) lives only in shared/inline/
// (mentions-as-links plan): one elsewhere fails too.
//   bun scripts/mention-regex-check.ts
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/** `@(` or `@[` before a letter class (`[\p{L}`, `[\w`, `[a-z`), or a `new RegExp(` built around `@${…}`. */
export const MENTION_REGEX = /@\(?\[(?:\\p\{L\}|\\w|a-z)|RegExp\(`[^`]*@\$\{/;
const ROOTS = ["src", "shared", "web", "cli"];
/** `\[(@` or `\[@` in a regex: the start of a `[@label](url)` link. */
export const LINK_REGEX = /\\\[\(?@/;
const SKIP =
  /(^|\/)(node_modules|generated|dist)(\/|$)|^shared\/refs\/|^shared\/inline\/|^web\/build\/|^cli\/cli\.mjs$/;

export function violations(files: { path: string; text: string }[]) {
  const out: string[] = [];
  for (const f of files) {
    if (SKIP.test(f.path)) continue;
    f.text.split("\n").forEach((line, i) => {
      if (MENTION_REGEX.test(line) || LINK_REGEX.test(line))
        out.push(`${f.path}:${i + 1}: ${line.trim().slice(0, 160)}`);
    });
  }
  return out;
}

function walk(
  dir: string,
  root: string,
  acc: { path: string; text: string }[],
) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name),
      path = relative(root, full);
    if (SKIP.test(path)) continue;
    if (statSync(full).isDirectory()) walk(full, root, acc);
    else if (/\.(ts|svelte)$/.test(name))
      acc.push({ path, text: readFileSync(full, "utf8") });
  }
  return acc;
}

if (import.meta.main) {
  const root = join(import.meta.dir, "..");
  const files = ROOTS.flatMap((r) => walk(join(root, r), root, []));
  const bad = violations(files);
  if (bad.length) {
    console.error(
      `Mention regexes outside shared/refs (move them there):\n${bad.join("\n")}`,
    );
    process.exit(1);
  }
  console.log(
    `mention regexes: only in shared/refs and shared/inline (${files.length} files)`,
  );
}
