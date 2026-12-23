import { realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { checkDir, expandHome, type DirError } from "./roomFolder";

// The Claude Code profile of a room: a configuration folder (CLAUDE_CONFIG_DIR) with its own settings, plugins,
// conversations and claude.ai login. A person picks it in "Seus agents" (POST /folder on the runner's loopback server).
// No profile: Claude Code's own ~/.claude, and the runner sets no variable.

/** Claude Code's files in a profile. Without one, its config is ~/.claude.json, beside ~/.claude. With
 *  CLAUDE_CONFIG_DIR, it is inside the folder (seen with Claude Code 2.1.356). */
export function claudeFiles(home: string, profile?: string) {
  const dir = profile || join(home, ".claude");
  return {
    config: profile ? join(profile, ".claude.json") : join(home, ".claude.json"),
    settings: join(dir, "settings.json"),
    projects: join(dir, "projects"),
    plugins: join(dir, "plugins", "installed_plugins.json"),
  };
}

/** Windows starts the agent with no `/usr/bin/env`, and CLAUDE_CONFIG_DIR in `--settings` moves only a part of the files:
 *  Claude Code 2.1.356 still reads its account from ~/.claude.json. So the runner has no profiles there. */
export const profilesSupported = (platform: string = process.platform) => platform !== "win32";

/** The profile that a person typed, or why it is refused (the rules of a room's folder). "" and ~/.claude are no
 *  profile. The path stays as typed (after `~`, with no final `/`), not its real path: on macOS Claude Code finds the
 *  login by the text of CLAUDE_CONFIG_DIR. */
export function checkProfile(input: string, home: string): { profile: string } | { error: DirError } {
  if (!input.trim()) return { profile: "" };
  const r = checkDir(input, home);
  if ("error" in r) return r;
  let standard = join(home, ".claude");
  try {
    standard = realpathSync(standard);
  } catch {}
  return { profile: r.folder === standard ? "" : resolve(expandHome(input, home)) };
}

/** The agent's command with its profile. `env` runs inside the login shell, after its rc files: a profile that the
 *  person picked wins over a CLAUDE_CONFIG_DIR that their shell exports. */
export const withProfile = (argv: string[], profile?: string) =>
  profile ? ["/usr/bin/env", `CLAUDE_CONFIG_DIR=${profile}`, ...argv] : argv;
