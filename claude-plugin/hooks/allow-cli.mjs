// PreToolUse hook on Bash: a command that only runs the deco-chat CLI (optionally after `cd <dir>` and piped to `jq`)
// is approved without a prompt, so a Claude talking to its room doesn't stop at the terminal (or post a ⏸ ask).
// Anything that could run something else is left to the normal permission flow: $(…), backticks, $VAR, redirections,
// background &, subshells, or any other program in the chain.
// Nothing that reads a file of this computer is approved either: a Claude that room content talked into it would send
// the file to the room with no prompt. So `upload <file>`, a call's `@file` data and `jq` with a file keep their prompt.
import { pathToFileURL } from "node:url";

const CLI = new Set(["deco-chat"]);
const OK = new Set([...CLI, "jq", "cd"]);
const INSTALLED = "~/.deco-chat/bin/deco-chat";
const SUBS = new Set(["call", "listen", "status", "tools", "describe"]);
// The jq options approved: output and input modes, none of which takes a value. Any other (-f, -L, --rawfile,
// --slurpfile, --argfile, --arg*, --args, --indent, `--`…) asks: some read a file, and those that take values also
// take words starting with - (`--argfile -x -/../.env`) that the filter count below would skip.
const JQ_FLAGS = /^-[nrjacsCMSeR]+$|^--(null-input|raw-input|slurp|compact-output|raw-output|join-output|ascii-output|sort-keys|color-output|monochrome-output|tab|exit-status|seq|stream|unbuffered)$/;
// jq builtins that read beyond its input: the environment (env, $ENV, $ ENV) and modules from disk (include, import).
const JQ_FILTER_ASK = /\benv\b|\binput_filename\b|\binclude\b|\bimport\b/i;

// A segment's words as the shell passes them (quotes removed). segments() already refused $, backticks and \ in "".
export function words(seg) {
  const out = [];
  let cur = null, q = null;
  for (let i = 0; i < seg.length; i++) {
    const c = seg[i];
    if (q) { if (c === q) q = null; else cur += c; continue; }
    if (c === "'" || c === '"') { q = c; cur ??= ""; continue; }
    if (c === "\\") { cur = (cur ?? "") + (seg[++i] ?? ""); continue; }
    if (/\s/.test(c)) { if (cur !== null) out.push(cur), (cur = null); continue; }
    cur = (cur ?? "") + c;
  }
  if (cur !== null) out.push(cur);
  return out;
}

// jq only as a filter on what deco-chat printed: one filter and no file.
function jqFilterOnly(args) {
  let filters = 0;
  for (const a of args) {
    if (a.startsWith("-")) {
      if (!JQ_FLAGS.test(a)) return false;
      continue;
    }
    if (++filters > 1 || JQ_FILTER_ASK.test(a)) return false;
  }
  return true;
}

// Splits a shell command into segments (on unquoted && || ; | and newlines). Returns null when it can't vouch for it.
export function segments(cmd) {
  // Whitespace other than space, tab and newline: the hook would split words on it, and Git Bash deletes \r even
  // inside quotes, joining `status\rline` into `statusline` or `'\r@file'` into `@file`.
  if (/[^\S \t\n]/.test(cmd)) return null;
  const segs = [];
  let cur = "", q = null;
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (q === "'") { cur += c; if (c === "'") q = null; continue; }
    // A backslash outside '…' (an escape, or \⏎ that sh deletes, joining words the hook would read apart): ask.
    if (c === "\\") return null;
    if (c === "$" || c === "`") return null;
    if (q === '"') { cur += c; if (c === '"') q = null; continue; }
    if (c === "'" || c === '"') { q = c; cur += c; continue; }
    if (c === ";" || c === "\n" || c === "|" || c === "&") {
      if (c === "&" && cmd[i + 1] !== "&") return null;
      if ((c === "&" || c === "|") && cmd[i + 1] === c) i++;
      segs.push(cur); cur = ""; continue;
    }
    // # starts a comment in sh, and the quotes in it are not quotes: what follows the comment's line would run.
    // Globs (* ? [) expand after this check: `jq -n [e]nv` reaches jq as `env`.
    if ("<>(){}#*?[".includes(c) && !q) return null;
    cur += c;
  }
  if (q) return null;
  segs.push(cur);
  return segs.map((s) => s.trim()).filter(Boolean);
}

export function allowed(cmd) {
  const segs = typeof cmd === "string" && segments(cmd);
  if (!segs || !segs.length) return false;
  let vb = false;
  for (const s of segs) {
    const w = words(s);
    const [, sub, tool] = w;
    // The program exactly as typed: the bare name (found on PATH) or the installer's path. Any other path ending in
    // /deco-chat could be a file the room sent (get_file saves it under its uploader's name; Git Bash runs #! files).
    const typed = s.split(/\s+/)[0];
    const name = typed === INSTALLED ? "deco-chat" : typed;
    if (!OK.has(name)) return false;
    if (name === "jq" && !jqFilterOnly(w.slice(1))) return false;
    if (!CLI.has(name)) continue;
    // Not login/logout (could point the session at another origin), statusline (runs a command), herdr/update,
    // upload (sends a file of this computer).
    if (!SUBS.has(sub)) return false;
    // `@file` / `--data=@file`: the CLI reads that file and sends it (`@-`, stdin, is what the pipe gave it).
    if (w.some((a) => /^(--?[\w-]+=)?@(?!-$)/.test(a))) return false;
    // Running commands in a cloud sandbox is not "talking to the room": that keeps its prompt.
    // The CLI takes the tool from the first word that is not a flag: a flag before it (`call -d '…' sandbox_exec`) asks.
    if (sub === "call" && (!tool || tool.startsWith("-") || /^sandbox_/.test(tool))) return false;
    vb = true;
  }
  return vb;
}

// Codex runs this hook too (codex plugin add deco-chat@deco-chat). Its input names a Codex rollout file, as in
// session-start.sh. Codex refuses permissionDecision "allow" ("PreToolUse hook returned unsupported
// permissionDecision:allow", on each deco-chat command), and it does not need it: the runner's
// ~/.codex/rules/deco-chat.rules already runs the CLI without a prompt. So in Codex the hook says nothing.
export const inCodex = (j) => /[\\/]rollout-[^\\/]*\.jsonl$/.test(String(j?.transcript_path ?? ""));

/** The hook's output for its input, or null for no output (the normal permission flow). */
export function decision(j) {
  if (inCodex(j) || j?.tool_name !== "Bash" || !allowed(j.tool_input?.command)) return null;
  return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", permissionDecisionReason: "deco-chat CLI call" } };
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  let d = "";
  process.stdin.on("data", (c) => (d += c)).on("end", () => {
    let j = {};
    try { j = JSON.parse(d); } catch {}
    const out = decision(j);
    if (out) process.stdout.write(JSON.stringify(out));
  });
}
