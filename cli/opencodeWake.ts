// OpenCode 2 (checked with 2.6.6): how the CLI wakes and follows an OpenCode session.
// - A session lives in OpenCode's background service (`opencode serve --service`), not in the window that shows it. Its
//   turn goes on when the window closes, so closing an agent's terminal must also interrupt the session.
// - `opencode api session.prompt` with `delivery: "queue"` starts a turn in an idle session, and waits for the end of
//   the current turn in a busy one. The same message id again adds nothing, so a retry is safe.
// - `opencode api` starts a stopped service, and a service that starts takes over the sessions that a private server
//   works on ("The server restarted while you were working"). So check opencodeUp before each call.
// - The window gives its environment to its session, in the place of the service's own. A subagent's session
//   (`parentID`) and a session after a restart of the service get the service's environment.
// - A private server (`--standalone`, `serve --port`) is not the one that `opencode api` reaches.
/// <reference path="../src/md.d.ts" />
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { SESSION_ENV } from "./clientSession";
import { type ListenerOpts, wakeListenerArgs } from "./codexWake";
import { agentCmd } from "./winShim";
import SKILL from "../claude-plugin/skills/deco-chat/SKILL.md" with { type: "text" };

/** An id as OpenCode makes it (`msg_`, `ses_`): 12 hex of the time, then 14 random characters. Lists sort by it, and
 *  the newest session comes first, so a session's time is inverted. */
export function opencodeId(kind: "msg" | "ses", now = Date.now()): string {
  const mask = (1n << 48n) - 1n;
  const time = (BigInt(now) * 4096n + 1n) & mask;
  const hex = (kind === "ses" ? ~time & mask : time).toString(16).padStart(12, "0");
  return `${kind}_${hex}${randomBytes(7).toString("hex")}`;
}

/** The environment of a call to OpenCode: with no session and no launch token, since the call can start the service, and
 *  the service gives its environment to subagents. */
export function opencodeEnv(base: Record<string, string | undefined>) {
  const env = { ...base };
  for (const name of Object.keys(env))
    if (/^(DECO_CHAT_(AGENT|SEAT|ROOM|ROLE|MODEL|RUNNER|TERMINALS)|CLAUDE_CODE_|CLAUDECODE$)/.test(name)) delete env[name];
  for (const name of Object.values(SESSION_ENV)) delete env[name];
  return env;
}

/** The program to run for `bin`: in the place of npm's `opencode.cmd` shim on Windows, the .exe it starts. The JSON of
 *  `api -d` can't go through cmd.exe (cli/winShim.ts), and Node refuses a .cmd without it (EINVAL). */
export function opencodeBinary(bin: string): string {
  const exe = join(dirname(bin), "node_modules", "@opencode", "cli", "bin", "opencode.exe");
  return /\.cmd$/i.test(bin) && existsSync(exe) ? exe : bin;
}

/** Runs `opencode <args>` and returns its stdout. Throws on a failure, with the output of both streams in the message. */
export type OpencodeExec = (args: string[]) => string;
export const opencodeExec =
  (bin: string, env: Record<string, string | undefined> = process.env, timeout = 15_000): OpencodeExec =>
  (args) => {
    const a = agentCmd(opencodeBinary(bin), args);
    try {
      return execFileSync(a.file, a.args, {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        env: opencodeEnv(env),
        timeout,
        maxBuffer: 16 << 20,
        windowsHide: true,
        shell: a.shell,
      });
    } catch (e) {
      const x = e as Error & { stdout?: string; stderr?: string };
      throw new Error([x.stdout, x.stderr].filter(Boolean).join("\n").trim().slice(0, 600) || x.message.split("\n")[0]);
    }
  };

/** Whether the background service runs. Only asks: it never starts it. */
export function opencodeUp(run: OpencodeExec): boolean {
  try {
    return /^https?:\/\//m.test(run(["service", "status"]));
  } catch {
    return false;
  }
}

const api = (operation: string, session: string, body?: object) => [
  "api",
  operation,
  "--param",
  `sessionID=${session}`,
  ...(body ? ["-d", JSON.stringify(body)] : []),
];
/** The session is gone for good (deleted), not a passing error. */
export const opencodeGone = (error: string) => /SessionNotFoundError/.test(error);

/** Puts one message in the session, which starts a turn (see the top of this file). Throws when it was not queued. */
export function opencodeWake(run: OpencodeExec, session: string, text: string, id: string): void {
  if (!opencodeUp(run)) throw new Error("the OpenCode service is stopped");
  run(api("session.prompt", session, { id, text, delivery: "queue" }));
}

/** Stops the session's turn, when the service runs. Never throws. */
export function opencodeInterrupt(run: OpencodeExec, session: string): void {
  try {
    if (opencodeUp(run)) run(api("session.interrupt", session));
  } catch {}
}

export type OpencodeSession = { parent: string | null; directory: string | null };
/** The session as OpenCode knows it; null when there is none with this id, undefined when OpenCode did not answer or its
 *  service is stopped. `up`: true when the caller just checked opencodeUp. */
export function opencodeSession(
  run: OpencodeExec,
  session: string,
  up = opencodeUp(run),
): OpencodeSession | null | undefined {
  if (!up) return undefined;
  try {
    const { data } = JSON.parse(run(api("session.get", session))) as {
      data?: { parentID?: unknown; location?: { directory?: unknown } };
    };
    if (!data) return undefined;
    return {
      parent: typeof data.parentID === "string" ? data.parentID : null,
      directory: typeof data.location?.directory === "string" ? data.location.directory : null,
    };
  } catch (e) {
    return opencodeGone((e as Error).message) ? null : undefined;
  }
}

/** Whether a subagent runs in this session. A session's parent never changes, so `cache` (a JSON file) keeps the answer:
 *  each `deco-chat` command asks. Undefined when it is not known (OpenCode did not answer, or a private server has the
 *  session): not kept, so it asks again the next time. */
export function opencodeDelegate(session: string, cache: string, run: OpencodeExec): boolean | undefined {
  let known: Record<string, boolean> = {};
  try {
    const raw: unknown = JSON.parse(readFileSync(cache, "utf8"));
    if (raw && typeof raw === "object" && !Array.isArray(raw)) known = raw as Record<string, boolean>;
  } catch {}
  if (typeof known[session] === "boolean") return known[session];
  const found = opencodeSession(run, session);
  if (!found) return undefined;
  const next = { ...Object.fromEntries(Object.entries(known).slice(-499)), [session]: !!found.parent };
  try {
    mkdirSync(dirname(cache), { recursive: true });
    writeFileSync(cache, JSON.stringify(next), { mode: 0o600 });
  } catch {}
  return !!found.parent;
}

/** The headers that tie a command to its agent. `own`: the launch token and the folder. A subagent sends neither. When it
 *  is not known whether it is one, and the runner did not open this session (`opened`), it sends neither too: with the
 *  folder, a subagent would take the main session's agent. The main session still has its agent by its own id. */
export const bindingOf = (
  delegate: boolean | undefined,
  opened: boolean,
  own: () => Record<string, string>,
): Record<string, string> =>
  delegate ? { "x-deco-chat-delegate": "1" } : delegate === undefined && !opened ? {} : own();

/** The arguments of the detached listener of an OpenCode session (as codexListenerArgs, cli/codexWake.ts). `pid`: the
 *  OpenCode window of the session. */
export const opencodeListenerArgs = (session: string, opts: ListenerOpts, pid?: unknown) =>
  wakeListenerArgs("opencode", session, opts, pid);

/** OpenCode's program, from a path or a process name. */
export const OPENCODE_PROGRAM = /(^|[\\/])opencode2?(\.exe)?$/i;
/** The subcommands of `opencode` that are not a window or a run of a person. */
const BACKGROUND =
  /^(serve|service|api|acp|auth|mcp|plugin|models|stats|session|debug|upgrade|update|uninstall|reload|machine|pair)$/;
/** An OpenCode that a person has open, from the lines of `ps -axo command=`: the desktop app, or an `opencode` program
 *  that is not a background one. The service stays up after the last window closes, so it does not count. */
export const opencodeOpenIn = (commands: readonly string[]): boolean =>
  commands.some((line) => {
    if (/OpenCode\.app\/Contents\/MacOS\//.test(line)) return true;
    const words = line.trim().split(/\s+/);
    const at = words.slice(0, 2).findIndex((word) => OPENCODE_PROGRAM.test(word));
    return at >= 0 && !BACKGROUND.test(words[at + 1] ?? "");
  });

/** The window that shows `session`, from the person's processes: the one that names it (`--session`), else the only one
 *  that names no session. A command of OpenCode runs under the service, not under its window, so the processes above it do not say it.
 *  Undefined when it is not clear: a wrong window would end the session when that window closes. */
export function opencodeWindowPid(
  rows: readonly { pid: number; ppid: number; command: string }[],
  session: string,
): number | undefined {
  const open = rows.filter((r) => opencodeOpenIn([r.command]));
  const pids = new Set(open.map((r) => r.pid));
  // npm's script and the program that it starts are one window: the script.
  const windows = open
    .filter((r) => !pids.has(r.ppid))
    .map((r) => ({ pid: r.pid, session: /\s(?:--session|-s)[=\s]+(ses[\w-]+)/.exec(r.command)?.[1] }));
  const named = windows.filter((w) => w.session === session);
  const found = named.length ? named : windows.filter((w) => !w.session);
  return found.length === 1 ? found[0]!.pid : undefined;
}

/** Runs OpenCode's window in this terminal, with the variables of `file` added to the environment. Returns its exit code.
 *  For Windows: herdr-core gives a program no environment there, and OpenCode has no setting for it (Claude Code has
 *  `--settings`, Codex its shell config). */
export function opencodeWindow(bin: string, file: string, args: string[]): Promise<number> {
  const vars = JSON.parse(readFileSync(file, "utf8")) as Record<string, string>;
  // Ctrl+C reaches this process too: only OpenCode decides what it does.
  process.on("SIGINT", () => {});
  return new Promise((done, fail) => {
    const child = spawn(opencodeBinary(bin), args, { stdio: "inherit", env: { ...process.env, ...vars } });
    child.once("error", fail);
    child.once("exit", (code) => done(code ?? 1));
  });
}

/** Whether a private server runs the command, from the command lines of the processes above it. After a restart of the
 *  service only the daemon of its shell commands is above: not private. */
export const opencodePrivate = (commands: readonly string[]): boolean => {
  const server = commands.find((line) => /^\S*opencode2?(\.exe)?\s+serve(\s|$)/i.test(line.trim()));
  return !!server && !/\s--service(\s|$)/.test(server);
};

// ---- The deco-chat skill in OpenCode ----
// OpenCode has no plugin marketplace that takes the Claude Code plugin. It reads skills from its config folder, so the
// CLI writes its own copy of the skill there.

/** The skill's file in OpenCode's config folder (it follows XDG_CONFIG_HOME on every platform). */
export const opencodeSkillFile = (env: Record<string, string | undefined> = process.env, home = homedir()) =>
  join(env.XDG_CONFIG_HOME || join(home, ".config"), "opencode", "skills", "deco-chat", "SKILL.md");
/** The skill there: "" none, "old" another version's, "ok" this CLI's. */
export function opencodeSkill(file = opencodeSkillFile()): "" | "old" | "ok" {
  try {
    return readFileSync(file, "utf8") === SKILL ? "ok" : "old";
  } catch {
    return "";
  }
}
/** Writes the skill. True when the file changed. Throws on a write error. */
export function ensureOpencodeSkill(file = opencodeSkillFile()): boolean {
  if (opencodeSkill(file) === "ok") return false;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, SKILL);
  return true;
}
