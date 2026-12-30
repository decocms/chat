import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { nodeBin } from "./doctor";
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
  dirs(join(codexHome(), "plugins", "cache")).some((m) =>
    existsSync(join(codexHome(), "plugins", "cache", m, "deco-chat")),
  );

/** Codex's key of each event in [hooks.state] (codex-rs/hooks/src/lib.rs hook_event_key_label). */
const EVENT_KEY: Record<string, string> = {
  SessionStart: "session_start",
  PostToolUse: "post_tool_use",
  PermissionRequest: "permission_request",
  PreToolUse: "pre_tool_use",
  Stop: "stop",
};

/** JSON with the keys of every object sorted, like serde_json after sort_all_objects. */
const sorted = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(sorted)
    : v && typeof v === "object"
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, sorted((v as Record<string, unknown>)[k])]),
        )
      : v;

/** Codex's trusted_hash of a deco-chat hook (codex-rs/hooks/src/engine/discovery.rs hook_hash and
 *  codex-rs/config/src/fingerprint.rs version_for_toml): sha256 of the sorted, compact JSON of the event's key, the
 *  matcher and the one handler, with Codex's defaults (`async: false`) and without the fields TOML drops (None). */
export function codexHookHash(eventKey: string, matcher: string | undefined, name: string, timeout: number): string {
  const identity = {
    event_name: eventKey,
    ...(matcher ? { matcher } : {}),
    hooks: [{ type: "command", command: command(name), timeout, async: false }],
  };
  return `sha256:${createHash("sha256")
    .update(JSON.stringify(sorted(identity)))
    .digest("hex")}`;
}

/** The [hooks.state] key and trusted_hash of each deco-chat hook in this ~/.codex/hooks.json text. Only groups that
 *  are exactly a deco-chat hook as this CLI writes it: a person's hook, or a changed one, never gets trust. */
export function decoChatHookTrust(hooksText: string, hooksPath: string): Record<string, string> {
  const events: Record<string, Group[]> = JSON.parse(hooksText)?.hooks ?? {};
  const out: Record<string, string> = {};
  for (const [event, groups] of Object.entries(events)) {
    const eventKey = Object.hasOwn(EVENT_KEY, event) ? EVENT_KEY[event] : undefined;
    if (!eventKey || !Array.isArray(groups)) continue;
    groups.forEach((g, i) => {
      const spec = HOOKS.find(([e, matcher, name, timeout]) => {
        const want = {
          ...(matcher ? { matcher } : {}),
          hooks: [{ type: "command", command: command(name), timeout }],
        };
        return e === event && JSON.stringify(sorted(g)) === JSON.stringify(sorted(want));
      });
      if (spec) out[`${hooksPath}:${eventKey}:${i}:0`] = codexHookHash(eventKey, spec[1], spec[2], spec[3]);
    });
  }
  return out;
}

/** config.toml with `[hooks.state."<key>"] trusted_hash = "<hash>"` for each entry, or null when it has them all.
 *  A line edit, like the folder trust: the rest of the file stays byte for byte. */
export function trustCodexHooks(toml: string, trust: Record<string, string>): string | null {
  const lines = toml ? toml.split("\n") : [];
  let changed = false;
  for (const [key, hash] of Object.entries(trust)) {
    const header = `[hooks.state.${JSON.stringify(key)}]`;
    const value = `trusted_hash = ${JSON.stringify(hash)}`;
    const at = lines.findIndex((l) => l.trim() === header);
    if (at < 0) {
      if (lines.length && lines[lines.length - 1] === "") lines.pop();
      lines.push(...(lines.length ? [""] : []), header, value, "");
      changed = true;
      continue;
    }
    let end = at + 1;
    while (end < lines.length && !lines[end].trim().startsWith("[")) end++;
    const old = lines.slice(at + 1, end).findIndex((l) => /^\s*trusted_hash\s*=/.test(l));
    if (old >= 0 && lines[at + 1 + old].trim() === value) continue;
    if (old >= 0) lines[at + 1 + old] = value;
    else lines.splice(at + 1, 0, value);
    changed = true;
  }
  return changed ? lines.join("\n") : null;
}

/** Writes the deco-chat hooks into ~/.codex/hooks.json when they are missing or old, and records them as trusted in
 *  [hooks.state] of ~/.codex/config.toml, with Codex's own hash. Without that trust Codex 0.171+ stops at "Hooks need
 *  review" before the runner's first prompt, and the agent never starts. Only deco-chat's hooks get trust. True when it
 *  wrote either file. */
export function ensureCodexHooks(): boolean {
  const f = join(codexHome(), "hooks.json");
  const next = mergeCodexHooks(existsSync(f) ? readFileSync(f, "utf8") : null);
  if (next !== null) writeFileSync(f, next);
  const trust = decoChatHookTrust(next ?? readFileSync(f, "utf8"), f);
  const cfg = join(codexHome(), "config.toml");
  const toml = trustCodexHooks(existsSync(cfg) ? readFileSync(cfg, "utf8") : "", trust);
  if (toml !== null) {
    mkdirSync(codexHome(), { recursive: true });
    writeFileSync(cfg, toml);
  }
  return next !== null || toml !== null;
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

/** `deco-chat hook <name>`: runs the plugin's hook script with this stdin, stdout and exit code. Without the plugin it
 *  does nothing. The .mjs hooks run on the Node.js on PATH, else ~/.deco-chat/node's (install.sh); without one, a line
 *  on stderr and exit 0, like the plugin's node.sh. */
export function runHook(name: string): Promise<never> {
  return new Promise(() => {
    const script = hookScript(name);
    if (!script) process.exit(0);
    const node = script.endsWith(".mjs") ? nodeBin() : "";
    if (script.endsWith(".mjs") && !node) {
      process.stderr.write(`deco-chat: the plugin's hook ${name} needs Node.js 18+, and there is none here. Run: deco-chat doctor --fix\n`);
      process.exit(0);
    }
    const child = spawn(node || "sh", [script], {
      windowsHide: true,
      stdio: "inherit",
    });
    // permission.sh and question.sh close their room question when Codex ends them.
    for (const s of ["SIGTERM", "SIGINT", "SIGHUP"] as const) process.on(s, () => child.kill(s));
    child.on("error", () => process.exit(0));
    child.on("exit", (code) => process.exit(code ?? 0));
  });
}
