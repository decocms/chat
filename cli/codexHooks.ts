import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { olderVersion } from "./versionOrder";

// Codex trusts a plugin's hooks by the hash of the plugin's contents: each deco-chat release asked the person to review
// all of them again, and until then every hook failed ("plugin contents changed; hook approval required"). Codex trusts
// a hook of ~/.codex/hooks.json by its definition only, so the CLI writes the hooks there with commands that never
// change (`deco-chat hook <name>`), and the plugin's .codex-plugin/plugin.json gives Codex no hooks. Claude Code still
// runs the plugin's hooks/hooks.json. No Notification: Codex has no such event.

/** [event, matcher, hook name, timeout in seconds]: the Codex events of claude-plugin/hooks/hooks.json. */
const HOOKS: [string, string | undefined, string, number][] = [
  ["SessionStart", "startup", "session-start", 5],
  ["PostToolUse", "Bash", "post-bash", 5],
  ["PermissionRequest", ".*", "permission", 630],
  ["PermissionRequest", "AskUserQuestion", "question", 630],
  ["PreToolUse", "Bash", "allow-cli", 5],
  ["Stop", undefined, "stop-listen", 10],
];

/** The plugin's script of each hook name (claude-plugin/hooks/). */
const SCRIPTS: Record<string, string> = {
  "session-start": "session-start.sh",
  "post-bash": "post-bash.sh",
  permission: "permission.sh",
  question: "question.sh",
  "allow-cli": "allow-cli.mjs",
  "stop-listen": "stop-listen.mjs",
};

const MARK = "deco-chat hook ";
const command = (name: string) => `command -v deco-chat >/dev/null 2>&1 && ${MARK}${name} || true`;

type Group = { matcher?: string; hooks?: { command?: unknown }[] };
const ours = (g: Group) => !!g?.hooks?.some((h) => typeof h?.command === "string" && h.command.includes(MARK));

/** The text of ~/.codex/hooks.json with the deco-chat hooks in it, or null when it already has them. The person's
 *  hooks stay, at the same place (Codex keys their trust by position). Throws on a file that is not JSON. */
export function mergeCodexHooks(text: string | null): string | null {
  const file = text?.trim() ? JSON.parse(text) : {};
  const events: Record<string, Group[]> = (file.hooks ??= {});
  let changed = false;
  for (const event of new Set(HOOKS.map((h) => h[0]))) {
    const want: Group[] = HOOKS.filter((h) => h[0] === event).map(([, matcher, name, timeout]) => ({
      ...(matcher ? { matcher } : {}),
      hooks: [{ type: "command", command: command(name), timeout }],
    }));
    const list = Array.isArray(events[event]) ? events[event] : [];
    if (JSON.stringify(list.filter(ours)) === JSON.stringify(want)) continue;
    events[event] = [...list.filter((g) => !ours(g)), ...want];
    changed = true;
  }
  return changed ? `${JSON.stringify(file, null, 2)}\n` : null;
}

const codexHome = () => process.env.CODEX_HOME || join(homedir(), ".codex");
const dirs = (d: string) => {
  try {
    return readdirSync(d);
  } catch {
    return [];
  }
};

/** Whether Codex has the deco-chat plugin (from any marketplace) in its cache. */
export const codexHasPluginCache = () =>
  dirs(join(codexHome(), "plugins", "cache")).some((m) => existsSync(join(codexHome(), "plugins", "cache", m, "deco-chat")));

/** Writes the deco-chat hooks into ~/.codex/hooks.json when they are missing or old. True when it wrote. Never writes
 *  trust into config.toml: Codex asks the person to review the new hooks once. */
export function ensureCodexHooks(): boolean {
  const f = join(codexHome(), "hooks.json");
  const next = mergeCodexHooks(existsSync(f) ? readFileSync(f, "utf8") : null);
  if (next === null) return false;
  writeFileSync(f, next);
  return true;
}

/** The newest installed copy of a hook's script: Codex's plugin cache, else Claude Code's (any marketplace). */
export function hookScript(name: string): string | undefined {
  const file = Object.hasOwn(SCRIPTS, name) ? SCRIPTS[name] : undefined;
  if (!file) return;
  let best: string | undefined, version: string | undefined;
  for (const cache of [join(codexHome(), "plugins", "cache"), join(homedir(), ".claude", "plugins", "cache")])
    for (const m of dirs(cache))
      for (const v of dirs(join(cache, m, "deco-chat"))) {
        const p = join(cache, m, "deco-chat", v, "hooks", file);
        if (existsSync(p) && (!best || olderVersion(version, v))) [best, version] = [p, v];
      }
  return best;
}

/** `deco-chat hook <name>`: runs the plugin's hook script with this stdin, stdout and exit code. Without the plugin
 *  (or node, for the .mjs hooks) it does nothing, like the plugin's own guards. */
export function runHook(name: string): Promise<never> {
  return new Promise(() => {
    const script = hookScript(name);
    if (!script) process.exit(0);
    const child = spawn(script.endsWith(".mjs") ? "node" : "sh", [script], { stdio: "inherit" });
    // permission.sh and question.sh close their room question when Codex ends them.
    for (const s of ["SIGTERM", "SIGINT", "SIGHUP"] as const) process.on(s, () => child.kill(s));
    child.on("error", () => process.exit(0));
    child.on("exit", (code) => process.exit(code ?? 0));
  });
}
