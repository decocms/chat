import { realpathSync, statSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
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

/** Why a profile is refused. `unsafe`: another user owns the folder or can write in it. */
export type ProfileError = DirError | "unsafe";

/** Another user owns the folder, or its group or others can write in it. They could put hooks in its settings, and
 *  Claude Code would run them as this user. Not on Windows (no uid, and no profiles). */
export function unsafeDir(dir: string, uid = process.getuid?.()): boolean {
  if (uid === undefined) return false;
  const st = statSync(dir);
  return st.uid !== uid || (st.mode & 0o022) !== 0;
}

/** The profile that a person typed, or why it is refused (the rules of a room's folder, and unsafeDir on its real
 *  path). "" and ~/.claude are no profile. The path stays as typed (after `~`, with no final `/`), not its real path: on macOS Claude Code finds the
 *  login by the text of CLAUDE_CONFIG_DIR. */
export function checkProfile(input: string, home: string): { profile: string } | { error: ProfileError } {
  if (!input.trim()) return { profile: "" };
  const r = checkDir(input, home);
  if ("error" in r) return r;
  let standard = join(home, ".claude");
  try {
    standard = realpathSync(standard);
  } catch {}
  if (r.folder === standard) return { profile: "" };
  try {
    if (unsafeDir(r.folder)) return { error: "unsafe" };
  } catch {
    return { error: "missing" };
  }
  return { profile: resolve(expandHome(input, home)) };
}

const REFUSED: Record<ProfileError, string> = {
  absolute: "is not a full path",
  missing: "does not exist",
  notDir: "is not a folder",
  outside: "is outside the home folder",
  home: "is the home folder",
  unsafe: "belongs to another user, or other users can write in it (chmod go-w)",
};
/** Why the runner does not open an agent with its saved profile, else undefined: the folder can change after the save
 *  (a link that now leads to another place, a new owner). */
export function profileRefusal(profile: string, home: string): string | undefined {
  if (!isAbsolute(profile)) return REFUSED.absolute;
  const r = checkProfile(profile, home);
  if ("error" in r) return REFUSED[r.error];
  return r.profile ? undefined : "now leads to ~/.claude";
}

/** A Claude with this CLAUDE_CONFIG_DIR uses the machine's own account: no variable, or ~/.claude. It does not read the
 *  saved profiles: a Claude can still run with a profile that its room no longer has. */
export function machineAccount(dir: string | undefined, home: string): boolean {
  if (!dir) return true;
  try {
    return realpathSync(dir) === realpathSync(join(home, ".claude"));
  } catch {
    return false;
  }
}

/** The agent's command with its profile. `env` runs inside the login shell, after its rc files: a profile that the
 *  person picked wins over a CLAUDE_CONFIG_DIR that their shell exports. */
export const withProfile = (argv: string[], profile?: string) =>
  profile ? ["/usr/bin/env", `CLAUDE_CONFIG_DIR=${profile}`, ...argv] : argv;
