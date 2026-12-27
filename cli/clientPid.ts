// The pid of the Claude Code, Codex or OpenCode that runs a listen: the hub keeps the session live while that pid runs
// (src/agentPresence.ts applyLiveSessions). A wrong pid ends the agent: on Windows (Circulei, Dec 2026, Git Bash)
// `ps -o` failed, the listen sent its parent shell, the shell ended with the listen, and the agent went off and then
// unlinked. Windows reads the process table once with PowerShell (CIM). When no claude or codex is found (or the table
// can't be read), the answer is the listen's parent, as before: never a far ancestor (Windows Terminal, explorer) that
// outlives the Claude and would keep a dead agent listening.
// That parent is not enough on Windows: Claude Code runs a background listen through a shell whose parent has already
// exited, so no walk reaches claude.exe, and the shell ends with the listen at every wake: the agent went off 6-13 s
// after each wake (Hugo, Dec 2026). Such a listen also sends its Claude's transcript, and the hub keeps it live while
// that transcript is written (listenerAlive).
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ClientKind } from "./clientSession";

/** A process: its parent, and its executable (macOS/Linux: `ps -o comm=`; Windows: Name and CommandLine). */
export type Proc = { ppid: number; exe: string; command?: string };

/** `opencode2`: the other name of OpenCode's program. `opencode-pty`: the daemon that runs its shell commands. */
const CLIENT = /(^|[\\/])(claude|codex|opencode)((?<=opencode)2)?(-pty)?(\.exe)?$/i;
/** A client run as a script (npm install: node.exe …\@anthropic-ai\claude-code\cli.js). */
const CLIENT_SCRIPT: readonly [RegExp, ClientKind][] = [
  [/@anthropic-ai[\\/]claude-code[\\/]/i, "claude"],
  [/@openai[\\/]codex[\\/]/i, "codex"],
  [/@opencode[\\/]cli[\\/]/i, "opencode"],
];
const clientOf = (p: Proc): ClientKind | undefined =>
  (CLIENT.exec(p.exe)?.[2]?.toLowerCase() as ClientKind | undefined) ??
  CLIENT_SCRIPT.find(([script]) => script.test(p.command ?? ""))?.[1];
/** The processes from `start` up, nearest first, at most 8. `parent` returns null (or throws) when it can't read a pid:
 *  the walk stops there. */
function* ancestors(start: number, parent: (pid: number) => Proc | null): Generator<Proc & { pid: number }> {
  let pid = start;
  try {
    for (let i = 0; i < 8 && pid > 1; i++) {
      const p = parent(pid);
      if (!p) return;
      yield { ...p, pid };
      pid = p.ppid;
    }
  } catch {}
}
/** Walk up from `start` to the first claude, codex or opencode, else undefined. */
export function agentAncestor(
  start: number,
  parent: (pid: number) => Proc | null,
): { pid: number; kind: ClientKind } | undefined {
  for (const p of ancestors(start, parent)) {
    const kind = clientOf(p);
    if (kind) return { pid: p.pid, kind };
  }
  return undefined;
}

export const agentPid = (start: number, parent: (pid: number) => Proc | null): number | undefined =>
  agentAncestor(start, parent)?.pid;

/** Windows' process table (Get-CimInstance Win32_Process) by pid; null when PowerShell can't read it. */
export function winProcesses(run = (): string =>
  execFileSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine | ConvertTo-Json -Compress",
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], windowsHide: true, timeout: 15_000, maxBuffer: 64 << 20 },
  )): Map<number, Proc> | null {
  try {
    const raw = JSON.parse(run()) as unknown;
    const rows = (Array.isArray(raw) ? raw : [raw]) as { ProcessId?: unknown; ParentProcessId?: unknown; Name?: unknown; CommandLine?: unknown }[];
    const out = new Map<number, Proc>();
    for (const r of rows)
      if (Number.isSafeInteger(r?.ProcessId) && Number.isSafeInteger(r?.ParentProcessId))
        out.set(r.ProcessId as number, {
          ppid: r.ParentProcessId as number,
          exe: typeof r.Name === "string" ? r.Name : "",
          ...(typeof r.CommandLine === "string" ? { command: r.CommandLine } : {}),
        });
    return out;
  } catch {
    return null;
  }
}

/** Windows' process table, read again after 10 s: the runner asks for it several times in a pass, and PowerShell is slow. */
let winSeen: { at: number; table: Map<number, Proc> | null } | undefined;
export function winTable(now = Date.now(), read = winProcesses): Map<number, Proc> | null {
  if (!winSeen || now - winSeen.at >= 10_000) winSeen = { at: now, table: read() };
  return winSeen.table;
}

/** The real system's process table as `parent` reads it: Windows reads CIM once, macOS/Linux ask `ps` per pid.
 *  `column`: what `ps` gives as `exe`, the executable or the whole command line. */
function systemParent(column: "comm" | "command" = "comm"): (pid: number) => Proc | null {
  if (process.platform === "win32") {
    const table = winTable();
    return (pid) => table?.get(pid) ?? null;
  }
  return (pid) => {
    const [ppid, ...exe] = execFileSync("ps", ["-o", `ppid=,${column}=`, "-p", String(pid)], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    })
      .trim()
      .split(/\s+/);
    return { ppid: Number(ppid), exe: exe.join(" ") };
  };
}

/** This process's claude, codex or opencode (see agentPid), with the real system; undefined when none runs it. */
export const ownAgentPid = (): number | undefined => agentPid(process.ppid, systemParent());
/** Which client runs this process: the nearest one above it. */
export const ownAgentKind = (): ClientKind | undefined => agentAncestor(process.ppid, systemParent())?.kind;

/** The command lines of the processes above this one, nearest first. */
export const ancestorCommands = (): string[] =>
  [...ancestors(process.ppid, systemParent("command"))].map((p) => p.command ?? p.exe);

/** The transcript of Claude Code session `sid` (<config>/projects/<folder>/<sid>.jsonl), or undefined. */
export function claudeTranscript(
  sid: string | undefined,
  base = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"),
): string | undefined {
  if (!sid || !/^[\w-]+$/.test(sid)) return undefined;
  const dir = join(base, "projects");
  try {
    for (const folder of readdirSync(dir)) {
      const file = join(dir, folder, `${sid}.jsonl`);
      if (existsSync(file)) return file;
    }
  } catch {}
  return undefined;
}

/** A transcript written this recently is a Claude at work. Long enough for one slow tool call (a test suite, a build);
 *  a Claude that exited goes off this long after its last write. */
export const TRANSCRIPT_FRESH_MS = 15 * 60_000;

/** A session the hub keeps live: the pid of its Claude (or of the listen's parent), and `log`, its transcript, when the
 *  listen found no Claude above it. */
export type Listener = { pid: number; book?: string; log?: string };

/** Whether the hub keeps a listener live at `now`: its pid runs, or its transcript was written within
 *  TRANSCRIPT_FRESH_MS. */
export function listenerAlive(
  l: Listener,
  now: number,
  alive = (pid: number): boolean => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  },
  mtime = (file: string): number | undefined => {
    try {
      return statSync(file).mtimeMs;
    } catch {
      return undefined;
    }
  },
): boolean {
  if (alive(l.pid)) return true;
  const written = l.log ? mtime(l.log) : undefined;
  return written !== undefined && now - written < TRANSCRIPT_FRESH_MS;
}
