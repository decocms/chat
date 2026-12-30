// Message text is read in one way (mentions-as-links plan, reviewer correction 1): through shared/inline/flatten.ts
// (flatText, flatChars, clipText, searchableText, flatLength), which turns each mention link into its @name. A reader
// that hands text to an LLM or to a plain consumer and skips it would show `[@x](https://…/a/a_…)`. This check fails on
// a read of text in src/, shared/ or cli/ that does neither:
//   - goes through a flatten helper on the same line, nor
//   - says why it may read the stored markdown with a `raw-text: <why>` comment on the line or in the 8 lines above
//     (stored or relayed as is, a prefix no link can start, or text that is not a message's).
// A read is: a `.text` property (not a `.text()` call), `last_text`, or a SQL `text LIKE`/`GLOB`/`instr(text`.
//   bun scripts/message-text-check.ts
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

export const READ =
  /(?<!\.\.)\.text\b(?!\s*\()|\blast_text\b|\btext\s+(?:NOT\s+)?(?:LIKE|GLOB)\b|instr\((?:\w+\.)?text\b/;
export const HELPER =
  /\b(?:flatText|flatChars|clipText|searchableText|flatLength|forOtherView|flatPeople)\(/;
const NOTE = /raw-text:\s*\S/;
const ROOTS = ["src", "shared", "cli"];
const SKIP =
  /(^|\/)(node_modules|generated|dist)(\/|$)|^shared\/inline\/|^cli\/cli\.mjs$/;

export function violations(files: { path: string; text: string }[]) {
  const out: string[] = [];
  for (const f of files) {
    if (SKIP.test(f.path)) continue;
    const lines = f.text.split("\n");
    lines.forEach((line, i) => {
      // A comment line is prose, not a read.
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
      if (!READ.test(line) || HELPER.test(line)) return;
      if (lines.slice(Math.max(0, i - 8), i + 1).some((l) => NOTE.test(l)))
        return;
      out.push(`${f.path}:${i + 1}: ${line.trim().slice(0, 160)}`);
    });
  }
  return out;
}

/** The display and agent-facing reads that must show each mention link under its current name (Gimenes, thread
 *  c9941b41): the quote, last_text, search, read_room and the web's snippet and copy. Each listed call passes a names
 *  resolver (namesNow, roomNames, flatNames, names, bridgeNames). Push and e-mail keep the name at send time. */
export const DISPLAY: { path: string; has: string }[] = [
  { path: "src/replyQuote.ts", has: "flatText(q.text" },
  { path: "src/book.ts", has: "text: flatChars(q.text, 400" },
  { path: "src/book.ts", has: "flatChars(rest.text, 500" },
  { path: "src/book.ts", has: "flatText(fields.last?.text ?? null" },
  { path: "src/book.ts", has: 'const text = flatText(m.text ?? ""' },
  { path: "src/book.ts", has: "text: flatText(m.text, flatNames" },
  { path: "web/features/chat/model.ts", has: "copiedText(quote, vb)," },
];
const NAMED = /namesNow\(\)|roomNames\(\)|flatNames|\bnames\b|bridgeNames\(/;
export function displayViolations(files: { path: string; text: string }[]) {
  return DISPLAY.flatMap((d) => {
    const lines = files.find((f) => f.path === d.path)?.text.split("\n") ?? [];
    const i = lines.findIndex((l) => l.includes(d.has));
    if (i < 0)
      return [`${d.path}: no line has "${d.has}" (moved? update DISPLAY)`];
    // The call may wrap: its line and the next two.
    return NAMED.test(lines.slice(i, i + 3).join(" "))
      ? []
      : [
          `${d.path}:${i + 1}: shows a link's stored label, not the current name`,
        ];
  });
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
    else if (/\.ts$/.test(name))
      acc.push({ path, text: readFileSync(full, "utf8") });
  }
  return acc;
}

if (import.meta.main) {
  const root = join(import.meta.dir, "..");
  const files = ROOTS.flatMap((r) => walk(join(root, r), root, []));
  const bad = [
    ...violations(files),
    ...displayViolations(
      DISPLAY.map((d) => ({
        path: d.path,
        text: readFileSync(join(root, d.path), "utf8"),
      })),
    ),
  ];
  if (bad.length) {
    console.error(
      `Message text read without shared/inline/flatten.ts (wrap it in flatText, or add a "raw-text: <why>" comment):\n${bad.join("\n")}`,
    );
    process.exit(1);
  }
  console.log(
    `message text: every read flattens or says why not (${files.length} files)`,
  );
}
