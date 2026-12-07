// The pid of the Claude Code or Codex that runs a listen: the hub keeps the session live while that pid runs
// (src/agentPresence.ts applyLiveSessions). A wrong pid ends the agent: on Windows (Circulei, Dec 2026, Git Bash)
// `ps -o` failed, the listen sent its parent shell, the shell ended with the listen, and the agent went off and then
// unlinked. Windows reads the process table once with PowerShell (CIM). If it can't tell, a long-lived ancestor wins
// over the short-lived shell: "can't tell" must never read as "the Claude exited".
import { execFileSync } from "node:child_process";

/** A process: its parent, and its executable (macOS/Linux: `ps -o comm=`; Windows: Name and CommandLine). */
export type Proc = { ppid: number; exe: string; command?: string };

const CLIENT = /(^|[\\/])(claude|codex)(\.exe)?$/i;
/** Claude Code or Codex run as a script (npm install: node.exe …\@anthropic-ai\claude-code\cli.js). */
const CLIENT_SCRIPT = /@anthropic-ai[\\/]claude-code[\\/]|@openai[\\/]codex[\\/]/i;
/** What sits between a client and its listen and ends with the listen: shells, shims, runtimes. */
const SHIM = /(^|[\\/])(bash|sh|zsh|dash|cmd|powershell|pwsh|conhost|env|node|bun|winpty|mintty)(\.exe)?$/i;

/** Walk up from `start`: the first claude or codex (`client`), and on Windows the first ancestor that is not a shell
 *  or shim (`fallback`). `parent` returns null (or throws) when it can't read a pid: the walk stops there. */
function walk(start: number, parent: (pid: number) => Proc | null, windows: boolean): { client?: number; fallback?: number } {
  let pid = start;
  let fallback: number | undefined;
  try {
    for (let i = 0; i < 8 && pid > 1; i++) {
      const p = parent(pid);
      if (!p) break;
      if (CLIENT.test(p.exe) || CLIENT_SCRIPT.test(p.command ?? "")) return { client: pid, fallback };
      if (windows && fallback === undefined && !SHIM.test(p.exe)) fallback = pid;
      pid = p.ppid;
    }
  } catch {}
  return { fallback };
}

/** Walk up from `start` to a claude or codex. Not found: on Windows the first ancestor that is not a shell or shim,
 *  else `start`. */
export function clientPid(start: number, parent: (pid: number) => Proc | null, windows: boolean): number {
  const w = walk(start, parent, windows);
  return w.client ?? w.fallback ?? start;
}

/** Only a claude or codex found by the walk, else undefined (a pid that must be the client itself). */
export function agentPid(start: number, parent: (pid: number) => Proc | null, windows: boolean): number | undefined {
  return walk(start, parent, windows).client;
}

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

/** The real system's process table as `parent` reads it: Windows reads CIM once, macOS/Linux ask `ps` per pid. */
function systemParent(): (pid: number) => Proc | null {
  if (process.platform === "win32") {
    const table = winProcesses();
    return (pid) => table?.get(pid) ?? null;
  }
  return (pid) => {
    const [ppid, ...exe] = execFileSync("ps", ["-o", "ppid=,comm=", "-p", String(pid)], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    })
      .trim()
      .split(/\s+/);
    return { ppid: Number(ppid), exe: exe.join(" ") };
  };
}

/** This process's client (see clientPid), with the real system. */
export const ownClientPid = (): number => clientPid(process.ppid, systemParent(), process.platform === "win32");

/** This process's claude or codex (see agentPid), with the real system; undefined when none runs it. */
export const ownAgentPid = (): number | undefined => agentPid(process.ppid, systemParent(), process.platform === "win32");
