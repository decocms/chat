// Claude Code's statusLine: `deco-chat statusline [command]` saves the plan's limits (5-hour and weekly) for the runner's
// report and the agent's card, then runs the person's own statusline command with the same input. The CLI puts it in
// ~/.claude/settings.json by itself: a person with no statusLine, or with another tool's, never saw Claude's usage.
import {
  accessSync,
  constants,
  copyFileSync,
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";

/** A statusLine command that already runs the wrapper (any path, quoted or not; Windows' `\` and `deco-chat.exe` too:
 *  without them the check never matched there, and each CLI start wrapped the wrapper again). */
const WRAPPED = /(^|[\s/\\'"])deco-chat(\.exe)?['"]?\s+statusline(\s|$)/i;

/** A word for sh that stays the same text: single quotes, and each ' as '\''. */
export const shellQuote = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

/** The command's first two words when they are `<deco-chat> statusline`, else undefined. */
function wrapperHead(command: string): string | undefined {
  const head = /^('[^']*'|[^\s']+)\s+statusline(?=\s|$)/.exec(command)?.[0];
  return head && WRAPPED.test(head) ? head : undefined;
}

/** A wrapper wrapped in itself (`<deco-chat> statusline '<deco-chat> statusline …'`, which the Windows miss above made
 *  over and over, each time quoting the quotes again, until settings.json was megabytes) down to one wrapper: the
 *  outermost binary (the newest path) with the innermost one's argument (the person's own command). Plain string work:
 *  the text can be far too big for a backtracking regex. */
export function unnestStatusLine(command: string): string {
  const outer = wrapperHead(command);
  if (!outer) return command;
  let cur = command;
  for (;;) {
    const head = wrapperHead(cur) as string;
    const word = cur.slice(head.length).trimStart();
    const inner = word.slice(1, -1).split(`'\\''`).join("'");
    if (word.length < 2 || shellQuote(inner) !== word || !wrapperHead(inner))
      return cur === command ? command : outer + cur.slice(head.length);
    cur = inner;
  }
}

/** The settings with the deco-chat statusline wrapper, or null when there is nothing to change. No statusLine: the
 *  wrapper alone. A command statusLine: the wrapper with the old command as one quoted word, which statusline() runs
 *  with sh as it is (quotes, `;`, `&&`, `if … fi` stay). Other fields (padding) stay. A statusLine that is not a command,
 *  or that already runs the wrapper, stays as it is; a wrapper nested in itself is unnested. */
export function wrapStatusLine(settings: Record<string, unknown>, bin: string): Record<string, unknown> | null {
  const self = `${/^[\w./@+-]+$/.test(bin) ? bin : shellQuote(bin)} statusline`;
  const cur = settings.statusLine;
  if (cur === undefined || cur === null) return { ...settings, statusLine: { type: "command", command: self } };
  if (typeof cur !== "object" || Array.isArray(cur)) return null;
  const line = cur as Record<string, unknown>;
  if (line.type !== undefined && line.type !== "command") return null;
  const command = typeof line.command === "string" ? line.command : "";
  if (WRAPPED.test(command)) {
    const flat = unnestStatusLine(command);
    return flat === command ? null : { ...settings, statusLine: { ...line, command: flat } };
  }
  return {
    ...settings,
    statusLine: { ...line, type: "command", command: command.trim() ? `${self} ${shellQuote(command)}` : self },
  };
}

/** The absolute path of the `deco-chat` command, as `command -v deco-chat` finds it (the Codex hooks run it so), with
 *  ~/.local/bin and ~/.deco-chat/bin after PATH (a runner started by the app can have a short PATH). The link, not its
 *  target: the link follows the app's and install.sh's updates. Else `fallback` (a compiled binary's own path). */
export function decoChatBin(pathEnv: string | undefined, home: string, fallback?: string): string | undefined {
  const dirs = [...(pathEnv ?? "").split(":"), join(home, ".local", "bin"), join(home, ".deco-chat", "bin")];
  for (const d of dirs) {
    if (!d.startsWith("/")) continue;
    const f = join(d, "deco-chat");
    try {
      accessSync(f, constants.X_OK);
      if (statSync(f).isFile()) return f;
    } catch {}
  }
  return fallback || undefined;
}

/** Put the wrapper in Claude Code's settings file (~/.claude/settings.json). True when it changed the file. Nothing when
 *  Claude Code has no folder, or the file is not a JSON object (never overwritten). The first change keeps a copy
 *  (settings.json.bak-deco-chat), and the file is written through a temporary file and a rename (next to the real file
 *  when it is a link, so the link stays). Throws on a write error. */
export function ensureStatusLine(file: string, bin: string): boolean {
  if (!existsSync(dirname(file))) return false;
  let settings: Record<string, unknown> = {};
  if (existsSync(file)) {
    const text = readFileSync(file, "utf8");
    if (text.trim()) {
      try {
        const parsed: unknown = JSON.parse(text);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return false;
        settings = parsed as Record<string, unknown>;
      } catch {
        return false;
      }
    }
  }
  const next = wrapStatusLine(settings, bin);
  if (!next) return false;
  const real = existsSync(file) ? realpathSync(file) : file;
  const backup = `${file}.bak-deco-chat`;
  if (existsSync(real) && !existsSync(backup)) copyFileSync(real, backup);
  const tmp = `${real}.deco-chat-${process.pid}`;
  writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`, { mode: existsSync(real) ? statSync(real).mode & 0o777 : 0o644 });
  renameSync(tmp, real);
  return true;
}

/** Whether Claude Code has the deco-chat plugin (from any marketplace) in its cache under `home`. */
export function claudeHasPluginCache(home: string): boolean {
  const cache = join(home, ".claude", "plugins", "cache");
  try {
    return readdirSync(cache).some((m) => existsSync(join(cache, m, "deco-chat")));
  } catch {
    return false;
  }
}
