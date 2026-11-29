// Every old name (before the rename to deco.chat, Nov 2026) that the CLI still reads, accepts or writes, and the
// paths that use them (shared/legacy.ts lists the kinds). The CLI names the fallbacks that it used (CLI_FALLBACKS) in
// x-deco-chat-legacy, with its version in x-deco-chat-cli, so the Worker can count who still needs each one.
// The final purge deletes this file (docs/workflow.md, "Old names").
import { copyFileSync, chmodSync, existsSync, lstatSync, readdirSync, renameSync, rmdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { CLI_FALLBACKS, OLD_CLI, OLD_ENV_PREFIX, OLD_HOME_DIR, OLD_HOST, OLD_MARKETPLACE, OLD_NPM_PACKAGE, OLD_ORIGIN, OLD_PLUGIN, OLD_ROOM_FILE } from "../shared/legacy";

export { OLD_CLI, OLD_HOME_DIR, OLD_HOST, OLD_MARKETPLACE, OLD_NPM_PACKAGE, OLD_ORIGIN, OLD_ROOM_FILE };

export type Fallback = keyof typeof CLI_FALLBACKS;

// ---- environment: DECO_CHAT_<X>, and the old VIBEBOOK_<X> ----

/** True when `env` has a VIBEBOOK_<X> without its DECO_CHAT_<X> twin. Read it before useBothEnvNames. A child of a new
 *  CLI gets both names, so it does not count. */
export const oldEnvNames = (env: Record<string, string | undefined>) =>
  Object.keys(env).some((k) => k.startsWith(OLD_ENV_PREFIX) && env[k] !== undefined && env[`DECO_CHAT_${k.slice(OLD_ENV_PREFIX.length)}`] === undefined);

/** Gives each variable both names, so the CLI reads only DECO_CHAT_<X> and every child (hooks, runner, tray, an old
 *  CLI) sees its name. DECO_CHAT_<X> wins: a VIBEBOOK_<X> is copied only when its twin is missing. */
export function useBothEnvNames(env: Record<string, string | undefined>) {
  for (const k of Object.keys(env))
    if (k.startsWith(OLD_ENV_PREFIX) && env[k] !== undefined && env[`DECO_CHAT_${k.slice(OLD_ENV_PREFIX.length)}`] === undefined)
      env[`DECO_CHAT_${k.slice(OLD_ENV_PREFIX.length)}`] = env[k];
  for (const [k, v] of Object.entries(env)) if (k.startsWith("DECO_CHAT_") && v !== undefined) env[`${OLD_ENV_PREFIX}${k.slice(10)}`] = v;
}
/** Sets DECO_CHAT_<name> and its old name. */
export function setEnvName(env: Record<string, string | undefined>, name: string, value: string) {
  env[`DECO_CHAT_${name}`] = value;
  env[`${OLD_ENV_PREFIX}${name}`] = value;
}

/** The headers for one request: the version always, the fallbacks when there are some. ASCII only. */
export function legacyHeaders(version: string, used: ReadonlySet<Fallback>): Record<string, string> {
  const list = (Object.keys(CLI_FALLBACKS) as Fallback[]).filter((f) => used.has(f));
  return { "x-deco-chat-cli": version, ...(list.length ? { "x-deco-chat-legacy": list.join(",") } : {}) };
}

// ---- the command, the site and the npm package ----

/** The command name to show and type: `deco-chat`, or the old one on a machine that has only the old one. */
export const cliName = (find: (cmd: string) => string | undefined) => (find("deco-chat") || !find(OLD_CLI) ? "deco-chat" : OLD_CLI);
/** The CLI on this machine: deco-chat, else its old command. */
export const findCli = (find: (cmd: string) => string | undefined) => find("deco-chat") ?? find(OLD_CLI);
/** A session made on the old site keeps talking to it: the CLI asks for a new login on the new one. */
export const movedOrigins = (origin: string): Record<string, string> => ({ [OLD_ORIGIN]: origin });
/** The message for a session of the old site. */
export const movedMessage = (moved: string) =>
  `${OLD_HOST} moved to ${moved}. Ask your human to run, in their own terminal: deco-chat login\n` +
  `O ${OLD_HOST} mudou para ${moved}. Peça pro seu humano rodar, no terminal dele: deco-chat login`;
/** A `ps` line of a running listen of this CLI (or of its old command). */
export const LISTEN_PROCESS = new RegExp(`(${OLD_CLI}|deco-chat).*listen|cli\\.mjs.*listen`);
/** The `ps` lines of Codex that are not a Codex that a person has open: its daemons, its subcommands, and Codex
 *  commands that run this CLI (also by its old command). */
export const CODEX_NOT_OPEN = new RegExp(`app-server|exec-server|code-mode|${OLD_CLI}|(^|\\/)codex\\s+(queue|exec|e|mcp|plugin|features|login|doctor)(\\s|$)`);

// ---- the room link of a folder ----

/** The files that link a folder to a room: `.deco-chat` (the new name), else the old one. */
export const ROOM_FILES = [".deco-chat", OLD_ROOM_FILE];
/** A room link in README, AGENTS.md or CLAUDE.md: the new site, or the old one. */
export const ROOM_LINK = new RegExp(`(?:chat\\.decocms\\.com|${OLD_HOST.replace(".", "\\.")})\\/b\\/([a-z0-9]{12})`);
/** True when the link names the old site (a `room` fallback). */
export const isOldRoomLink = (link: string) => link.startsWith(OLD_HOST);

// ---- the Claude Code plugin, its marketplace, and Codex ----

/** The plugin ids of the old plugin (now its stub), in either marketplace name. */
export const oldPlugins = (marketplace: string) => [`${OLD_PLUGIN}@${marketplace}`, `${OLD_PLUGIN}@${OLD_MARKETPLACE}`];
/** The listen command of the old plugin, or of its stub. */
export const OLD_LISTEN_COMMAND = `/${OLD_PLUGIN}:listen`;
/** The Codex rules file of the runner had the old name until Nov 2026. */
export const OLD_CODEX_RULES = `${OLD_CLI}.rules`;
/** The Codex rule that lets the old command run outside the sandbox. */
export const OLD_CODEX_RULE = `prefix_rule(pattern=["${OLD_CLI}"], decision="allow")`;
/** A `codex plugin list` line of the plugin, in its new or old name, from either marketplace. */
export const CODEX_PLUGIN_LINE = new RegExp(`(deco-chat|${OLD_PLUGIN})@(deco-chat|${OLD_MARKETPLACE})\\s+installed`);

// ---- the CLI's folder: ~/.deco-chat (Gimenes #6527, rename wave 2), until Nov 2026 ~/.vibebook ----
// On the first run of a new CLI, the old folder moves to the new name and a link with the old name points to it, so a
// menu bar app, a runner or a hook that still uses ~/.vibebook keeps working. Anything that fails keeps the old folder
// in use.

export const NEW_DIR = ".deco-chat";
export const OLD_DIR = OLD_HOME_DIR;

type Fs = {
  lstat: (p: string) => { isDirectory(): boolean; isSymbolicLink(): boolean } | undefined;
  rename: (from: string, to: string) => void;
  symlink: (target: string, path: string, type: "dir" | "junction") => void;
};

const realFs: Fs = {
  lstat: (p) => {
    try {
      return lstatSync(p);
    } catch {
      return undefined;
    }
  },
  rename: renameSync,
  symlink: symlinkSync,
};

/** Point `old` at `neu` (a junction on Windows, which needs no admin rights). An empty folder that an old process
 *  made again at `old` in the moment between the move and the link is removed first. False when `old` stays as is. */
function linkOld(neu: string, old: string, platform: string, fs: Fs): boolean {
  const st = fs.lstat(old);
  if (st?.isSymbolicLink()) return true;
  if (st?.isDirectory()) {
    try {
      if (readdirSync(old).length) return false;
      rmdirSync(old);
    } catch {
      return false;
    }
  } else if (st) return false;
  try {
    fs.symlink(neu, old, platform === "win32" ? "junction" : "dir");
    return true;
  } catch {
    return !!fs.lstat(old)?.isSymbolicLink(); // another CLI made it at the same moment
  }
}

/** The CLI's folder in `home`, moved from ~/.vibebook to ~/.deco-chat when that is safe:
 *  - ~/.deco-chat is there (a folder or a link): use it. If ~/.vibebook is missing, link it to the new one.
 *  - ~/.vibebook is a real folder and ~/.deco-chat is missing: one atomic rename, then the link. If the rename fails
 *    (Windows: a file in it is open), use ~/.vibebook. If the link fails, the folder moves back.
 *  - ~/.vibebook is a link, or anything else: use it as it is.
 *  - Neither: ~/.deco-chat (a new machine).
 *  Two CLIs at the same time: only one rename succeeds; the other finds ~/.deco-chat and uses it. */
export function resolveHome(home: string, platform: string = process.platform, fs: Fs = realFs): string {
  const neu = join(home, NEW_DIR), old = join(home, OLD_DIR);
  const n = fs.lstat(neu), o = fs.lstat(old);
  if (n) {
    if (!o && n.isDirectory()) linkOld(neu, old, platform, fs);
    return neu;
  }
  if (!o) return neu;
  if (o.isSymbolicLink() || !o.isDirectory()) return old;
  try {
    fs.rename(old, neu);
  } catch {
    return fs.lstat(neu) ? neu : old; // another CLI moved it first, or the move failed
  }
  if (linkOld(neu, old, platform, fs)) return neu;
  try {
    fs.rename(neu, old);
    return old;
  } catch {
    return neu;
  }
}

/** A machine that install.sh set up before CLI 1.8.1 has only bin/vibebook: add bin/deco-chat (the same script), and
 *  its link in ~/.local/bin when bin/vibebook has one there. Never throws. */
export function addDecoChatCommand(dir: string, home: string, platform: string = process.platform) {
  if (platform === "win32") return;
  try {
    const bin = join(dir, "bin");
    const old = join(bin, OLD_CLI), neu = join(bin, "deco-chat");
    if (!existsSync(old) || existsSync(neu)) return;
    copyFileSync(old, neu);
    chmodSync(neu, 0o755);
    const local = join(home, ".local", "bin");
    if (lstatSync(join(local, OLD_CLI), { throwIfNoEntry: false })?.isSymbolicLink() && !existsSync(join(local, "deco-chat"))) symlinkSync(neu, join(local, "deco-chat"));
  } catch {}
}
