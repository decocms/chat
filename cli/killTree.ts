// How the runner stops a process tree (Gimenes, Dec 2026: "try to kill, and if something is wrong, kill -9 on timeout;
// if not even kill -9 solves it, show an error"). One path for every stop: an agent removed in the app, a terminal that
// did not /exit in time, and the failsafe sweep of standalone Claudes the runner opened that outlived their terminal.
//   1. read the process table once (a child whose parent dies moves to init and could not be found after),
//   2. ask nicely: the caller's own step (hc kill: hangup) and SIGTERM to each pid of the tree,
//   3. wait up to `grace`; then SIGKILL each pid still alive,
//   4. wait up to `confirm`: a pid still alive then (uninterruptible I/O, another user's pid) is an error with a reason.
// A zombie (stat Z) counts as dead: it runs nothing, only its parent has not read its exit.
//
// The sweep (orphanRoots) kills only what it can prove is the runner's: a process whose environment carries the launch
// token the runner gives each agent (DECO_CHAT_AGENT_ID=a_<32 hex>:<32 hex>, cli/deco-chat.ts coreArgv), outside every
// live herdr-core terminal, not the runner (or its children), not an ancestor of a terminal (herdr-core itself), and
// older than `minAge`. A Claude the person opened by hand has no such token and is never touched.

/** One row of the process table (`ps -A -o pid=,ppid=,stat=,etime=,command=`). */
export type ProcessRow = { pid: number; ppid: number; stat?: string; /** seconds */ age?: number; command?: string };

/** `[[dd-]hh:]mm:ss` (ps etime) in seconds; NaN when it is not one. */
export function parseEtime(s: string): number {
  const m = s.trim().match(/^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/);
  if (!m) return NaN;
  return Number(m[1] ?? 0) * 86400 + Number(m[2] ?? 0) * 3600 + Number(m[3]) * 60 + Number(m[4]);
}

/** The rows of `ps -A -o pid=,ppid=,stat=,etime=,command=` (also plain `pid ppid` lines). */
export function parseProcessTable(text: string): ProcessRow[] {
  return text.split("\n").flatMap((line) => {
    const m = line.trim().match(/^(\d+)\s+(\d+)(?:\s+(\S+)\s+(\S+)(?:\s+(.*))?)?$/);
    if (!m) return [];
    const age = m[4] ? parseEtime(m[4]) : NaN;
    return [{ pid: Number(m[1]), ppid: Number(m[2]), ...(m[3] ? { stat: m[3] } : {}), ...(Number.isFinite(age) ? { age } : {}), ...(m[5] ? { command: m[5] } : {}) }];
  });
}

/** The process tree of `roots`: each root that runs and all its descendants, parents before children. A pid ≤ 1 (init,
 *  launchd) is never in it, nor a pid of `spare` (and what runs under it). */
export function processTree(roots: number[], table: ProcessRow[], spare: ReadonlySet<number> = new Set()): number[] {
  const children = new Map<number, number[]>();
  for (const r of table) children.set(r.ppid, [...(children.get(r.ppid) ?? []), r.pid]);
  const running = new Set(table.map((r) => r.pid));
  const out: number[] = [];
  const seen = new Set<number>();
  const queue = roots.filter((p) => p > 1 && running.has(p));
  while (queue.length) {
    const pid = queue.shift()!;
    if (seen.has(pid) || pid <= 1 || spare.has(pid)) continue;
    seen.add(pid);
    out.push(pid);
    queue.push(...(children.get(pid) ?? []));
  }
  return out;
}

/** The pids above `pids` in the table (their parents, up to init). */
export function ancestors(pids: number[], table: ProcessRow[]): Set<number> {
  const parent = new Map(table.map((r) => [r.pid, r.ppid]));
  const out = new Set<number>();
  for (const p of pids) {
    let q = parent.get(p);
    while (q && q > 1 && !out.has(q)) {
      out.add(q);
      q = parent.get(q);
    }
  }
  return out;
}

/** The agent id of a runner's launch token in a process's environment (or command line), else null. */
export const MARKER = /(?:^|\s)DECO_CHAT_AGENT_ID=(a_[a-f0-9]{32}):[a-f0-9]{32}(?:\s|$)/;
export const markerOf = (text: string) => text.match(MARKER)?.[1] ?? null;

/** herdr-core and its client never are an agent's process, whatever their environment says. */
const HERDR = /(^|\/)(hc|herdr[\w-]*)(\s|$)/;

/** A standalone process tree of the runner's: its top pid, the agent it was opened for, and its command. */
export type Orphan = { pid: number; agent_id: string; command: string };

/** An agent's own program (Claude Code, Codex, OpenCode), as ps shows its command. */
const AGENT_PROGRAM = /^(?:\S*\/)?(?:claude|codex|opencode2?)(?:\.exe)?(?:\s|$)|^(?:\S*\/)?(?:node|bun)\s+\S*\/(?:claude|codex|opencode2?)(?:\.m?js)?(?:\s|$)/;
export const agentProgram = (command: string) => AGENT_PROGRAM.test(command);

/** OpenCode's background service and the daemon of its shell commands. */
const OPENCODE_SERVICE = /^\S*opencode2?(?:\.exe)?\s+serve\s(?:.*\s)?--service(?:\s|$)|^\S*opencode-pty(?:\.exe)?\s+daemon(?:\s|$)/;
/** The shared daemons (Codex's app-server, OpenCode's service) hold the person's other sessions too, and may inherit the
 *  first room's launch token. */
const daemonRoots = (table: ProcessRow[]) =>
  table
    .filter(
      (row) =>
        /[\\/]app-server-daemon[\\/]releases[\\/]/.test(row.command?.split(/\s+--/)[0] ?? "") ||
        OPENCODE_SERVICE.test(row.command ?? ""),
    )
    .map((row) => row.pid);

/**
 * The failsafe sweep's targets: the top of each tree of processes marked with an agent's launch token (`marked`: pid →
 * agent id) that runs outside every live terminal. `keep`: the root pids of the live herdr-core terminals and the
 * runner's own pid: what runs under them, and what runs above them (herdr-core, the runner's parents), is spared.
 * `running`: the agents that run here now in their terminal: of these only a stray Claude, Codex or OpenCode is a target (a second
 * one for the same agent), not a process it started and left running on purpose (a dev server). `minAge` (seconds): a
 * process younger than that is left for the next sweep.
 */
export function orphanRoots(
  table: ProcessRow[],
  marked: ReadonlyMap<number, string>,
  keep: number[],
  o: { minAge?: number; running?: ReadonlySet<string> } = {},
): Orphan[] {
  const minAge = o.minAge ?? 20;
  const daemons = daemonRoots(table);
  const spared = new Set([...processTree([...keep, ...daemons], table), ...ancestors(keep, table), ...keep]);
  const rows = new Map(table.map((r) => [r.pid, r]));
  const candidate = (pid: number) => {
    const r = rows.get(pid);
    const agent = marked.get(pid);
    if (!r || !agent || pid <= 1 || spared.has(pid)) return false;
    if ((r.age ?? 0) < minAge || HERDR.test(r.command ?? "") || /^Z/.test(r.stat ?? "")) return false;
    return !o.running?.has(agent) || agentProgram(r.command ?? "");
  };
  return [...marked.keys()]
    .filter((pid) => candidate(pid) && !candidate(rows.get(pid)!.ppid))
    .sort((a, b) => a - b)
    .map((pid) => ({ pid, agent_id: marked.get(pid)!, command: (rows.get(pid)!.command ?? "").split(/\s+/)[0].slice(0, 60) }));
}

/** How long a tree has after SIGTERM before SIGKILL, and after SIGKILL before it is an error. */
export const KILL_GRACE = 5_000;
export const KILL_CONFIRM = 3_000;

export type KillDeps = {
  /** A fresh process table. */
  table(): ProcessRow[];
  /** Send a signal; a pid already gone is fine. */
  signal(pid: number, sig: "SIGTERM" | "SIGKILL"): void;
  /** The pid still runs (not a zombie). */
  alive(pid: number): boolean;
  sleep(ms: number): Promise<void>;
  now(): number;
};

export type KillResult =
  /** Every pid of the tree is gone. `forced`: the ones that needed SIGKILL. */
  | { ok: true; pids: number[]; forced: number[] }
  /** Some pids still run after SIGKILL. `reason`: one line for the person. */
  | { ok: false; pids: number[]; forced: number[]; survivors: number[]; reason: string };

/** SIGTERM the tree of `roots`, wait, SIGKILL what is left, wait, confirm. `polite`: the caller's own gentle step, run
 *  before SIGTERM (hc kill). The tree is read before anything is signalled. */
export async function killTree(
  roots: number[],
  deps: KillDeps,
  o: { grace?: number; confirm?: number; poll?: number; spare?: ReadonlySet<number>; polite?: () => void } = {},
): Promise<KillResult> {
  const grace = o.grace ?? KILL_GRACE,
    confirm = o.confirm ?? KILL_CONFIRM,
    poll = o.poll ?? 200;
  const table = deps.table();
  const pids = processTree(roots, table, new Set([...(o.spare ?? []), ...daemonRoots(table)]));
  const commands = new Map(table.map((r) => [r.pid, (r.command ?? "").split(/\s+/)[0].replace(/^.*\//, "").slice(0, 40)]));
  try {
    o.polite?.();
  } catch {}
  if (!pids.length) return { ok: true, pids, forced: [] };
  const send = (pid: number, sig: "SIGTERM" | "SIGKILL") => {
    try {
      deps.signal(pid, sig);
    } catch {}
  };
  const left = () => pids.filter((p) => deps.alive(p));
  const waitGone = async (ms: number) => {
    const until = deps.now() + ms;
    let alive = left();
    while (alive.length && deps.now() < until) {
      await deps.sleep(poll);
      alive = left();
    }
    return alive;
  };
  for (const p of pids) send(p, "SIGTERM");
  const stubborn = await waitGone(grace);
  if (!stubborn.length) return { ok: true, pids, forced: [] };
  for (const p of stubborn) send(p, "SIGKILL");
  const survivors = await waitGone(confirm);
  if (!survivors.length) return { ok: true, pids, forced: stubborn };
  const named = survivors.slice(0, 3).map((p) => `${p}${commands.get(p) ? ` (${commands.get(p)})` : ""}`);
  return {
    ok: false,
    pids,
    forced: stubborn,
    survivors,
    reason: `${survivors.length === 1 ? "pid" : "pids"} ${named.join(", ")}${survivors.length > 3 ? "…" : ""} still running after SIGKILL`,
  };
}
