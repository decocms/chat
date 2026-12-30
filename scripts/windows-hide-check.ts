// Every child process the CLI starts passes `windowsHide: true`. On Windows a process with no console (the runner's
// detached children: each Claude's waker, `maintain`, the hub) gives each console program it starts (git, claude, codex,
// cmd) a console window of its own unless that start hides it: dozens of terminals flashed open and shut whenever the
// app reopened and its agents came back (Hugo, 2026-12-30). The option does nothing elsewhere. Fails on a
// `node:child_process` call in cli/ whose arguments do not name it. An explicit `windowsHide: false` (with its reason,
// as cli/browser.ts: rundll32 would hand SW_HIDE on to the browser) passes.
//   bun scripts/windows-hide-check.ts
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const CALL = /(?<![\w.$]|function )(spawn|spawnSync|exec|execSync|execFile|execFileSync)\(/g;

/** `file:line: call` for each call without `windowsHide`, in a file that imports node:child_process. */
export function violations(files: { path: string; text: string }[]): string[] {
  const out: string[] = [];
  for (const f of files) {
    if (!f.text.includes('"node:child_process"')) continue;
    for (const m of f.text.matchAll(CALL)) {
      let depth = 0,
        end = m.index + m[0].length - 1;
      for (; end < f.text.length; end++) {
        if (f.text[end] === "(") depth++;
        else if (f.text[end] === ")" && --depth === 0) break;
      }
      if (/windowsHide\s*:/.test(f.text.slice(m.index, end))) continue;
      const line = f.text.slice(0, m.index).split("\n").length;
      out.push(`${f.path}:${line}: ${f.text.split("\n")[line - 1].trim().slice(0, 140)}`);
    }
  }
  return out;
}

if (import.meta.main) {
  const files = readdirSync("cli")
    .filter((n) => n.endsWith(".ts") && !n.endsWith(".test.ts"))
    .map((n) => ({ path: join("cli", n), text: readFileSync(join("cli", n), "utf8") }));
  const bad = violations(files);
  if (bad.length) {
    console.error(`A child process in cli/ without windowsHide: true (a console window on Windows):\n${bad.join("\n")}`);
    process.exit(1);
  }
}
