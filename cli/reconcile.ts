// The runner's reconcile (owner, Dec 2026: "the server asks the CLI, and the CLI only accepts what the server asks"). The
// server sends the machine's desired list (src/desiredState.ts); this pure function compares it with the live terminals
// of herdr-core and says what to do. Nothing local decides what runs: no cached seat, no adopted terminal, no room
// list. A terminal is the runner's when its name starts with `dc-` (this runner, labels deco-chat.agent and
// deco-chat.epoch) or `vb-` (an older runner, no agent id). Every other terminal (a Claude the person opened by hand)
// is never touched. An agent of the server's kill list (its person removed it) has its terminal killed at once, not
// closed with /exit as an agent switched off.

/** One agent that must run on this machine, as the server sends it. */
export type DesiredAgent = {
  agent_id: string;
  room_id: string;
  title: string;
  name: string;
  kind: "claude" | "codex";
  machine: string;
  token: string;
  epoch: number;
  session: string | null;
  /** Its own session waits on its room now (the server's "ouvindo"). */
  listening?: boolean;
};

/** A live terminal of herdr-core, with the labels the runner gave it. */
export type LiveTerminal = {
  address: string;
  name?: string | null;
  /** deco-chat.agent: the agent it was opened for. */
  agent_id?: string | null;
  /** deco-chat.epoch: the launch epoch it was opened with. */
  epoch?: number | null;
  /** deco-chat.room (also an older runner's label). */
  room?: string | null;
};

export type Action =
  /** No live terminal for this agent: open one. */
  | { do: "open"; agent: DesiredAgent; why: string }
  /** Its terminal is of an older launch, or has no agent id: close it; the next pass opens the agent again. */
  | { do: "reopen"; agent: DesiredAgent; terminal: LiveTerminal; why: string }
  /** A terminal of the runner whose agent is not desired here: close it (/exit, so its conversation is kept). */
  | { do: "close"; terminal: LiveTerminal; why: string }
  /** A terminal of an agent its person removed (the server's kill list): kill its process tree at once (SIGKILL). */
  | { do: "kill"; agent_id: string; epoch: number; terminal: LiveTerminal; why: string }
  /** An agent of the kill list with no live terminal here: it is gone, report it so. */
  | { do: "gone"; agent_id: string; epoch: number }
  /** It runs as desired. */
  | { do: "keep"; agent: DesiredAgent; terminal: LiveTerminal };

/** The runner's own terminals: this runner's (`dc-`) and an older runner's (`vb-`). */
export const ownTerminal = (t: Pick<LiveTerminal, "name">) => /^(dc|vb)-/.test(t.name ?? "");

/** The name of an agent's terminal: unique among live terminals (≤ 32 characters), per agent and launch. */
export const terminalName = (agent: string, epoch: number) => `dc-${agent.replace(/^a_/, "").slice(0, 20)}-${epoch}`.slice(0, 32);

/** A removed agent that the runner must kill (src/desiredState.ts killFor). */
export type KillAgent = { agent_id: string; epoch: number };

/** What to do so that this machine runs exactly `desired`. `machine`: this machine's id (an entry of another machine is
 *  ignored). `kill`: the agents its person removed: their terminals are killed, not closed (an agent in both lists is
 *  desired: the list wins). Kills come first, then closes, reopens and opens; keeps last. */
export function reconcile(machine: string, desired: DesiredAgent[], terminals: LiveTerminal[], kill: KillAgent[] = []): Action[] {
  const want = new Map<string, DesiredAgent>();
  for (const d of desired) if (d.machine === machine && !want.has(d.agent_id)) want.set(d.agent_id, d);
  const mine = terminals.filter(ownTerminal);
  const killing = new Map<string, KillAgent>();
  for (const k of kill) if (!want.has(k.agent_id)) killing.set(k.agent_id, k);
  const kills: Action[] = [],
    closes: Action[] = [],
    reopens: Action[] = [],
    opens: Action[] = [],
    keeps: Action[] = [];
  const served = new Set<string>();
  // Terminals with an agent id: kept (one per agent, its current epoch), reopened (an older epoch) or closed.
  for (const t of mine) {
    if (!t.agent_id) continue;
    const d = want.get(t.agent_id);
    const k = killing.get(t.agent_id);
    if (!d && k) {
      kills.push({ do: "kill", agent_id: k.agent_id, epoch: k.epoch, terminal: t, why: "its agent was removed" });
      continue;
    }
    if (!d) {
      closes.push({ do: "close", terminal: t, why: "its agent is not desired on this machine (switched off, removed or moved)" });
      continue;
    }
    if ((t.epoch ?? -1) !== d.epoch) {
      reopens.push({ do: "reopen", agent: d, terminal: t, why: `it was opened for launch ${t.epoch ?? "?"}, the server wants launch ${d.epoch}` });
      served.add(d.agent_id); // not opened again until this one is gone
      continue;
    }
    if (served.has(d.agent_id)) {
      closes.push({ do: "close", terminal: t, why: "a second terminal of the same agent" });
      continue;
    }
    served.add(d.agent_id);
    keeps.push({ do: "keep", agent: d, terminal: t });
  }
  // Terminals of an older runner (no agent id): reopened for the desired agent of their room, else closed.
  for (const t of mine) {
    if (t.agent_id) continue;
    const d = [...want.values()].find((x) => x.room_id === t.room && !served.has(x.agent_id));
    if (d) {
      reopens.push({ do: "reopen", agent: d, terminal: t, why: "it has no agent id (an older runner opened it)" });
      served.add(d.agent_id);
    } else closes.push({ do: "close", terminal: t, why: "it has no agent id and no agent is desired in its room" });
  }
  for (const d of want.values()) if (!served.has(d.agent_id)) opens.push({ do: "open", agent: d, why: "desired and not running" });
  // Gone only when nothing of it can still run here: an older runner's terminal (no agent id) that is closing now may be
  // its terminal, so the report waits until that one is gone too.
  const legacyClosing = closes.some((a) => a.do === "close" && !a.terminal.agent_id);
  const gone: Action[] = [...killing.values()]
    .filter((k) => !legacyClosing && !mine.some((t) => t.agent_id === k.agent_id))
    .map((k) => ({ do: "gone", agent_id: k.agent_id, epoch: k.epoch }));
  return [...kills, ...gone, ...closes, ...reopens, ...opens, ...keeps];
}

/** One row of the process table (`ps -A -o pid=,ppid=`). */
export type ProcessRow = { pid: number; ppid: number };

/** The rows of `ps -A -o pid=,ppid=`. */
export function parseProcessTable(text: string): ProcessRow[] {
  return text.split("\n").flatMap((line) => {
    const m = line.trim().match(/^(\d+)\s+(\d+)$/);
    return m ? [{ pid: Number(m[1]), ppid: Number(m[2]) }] : [];
  });
}

/** The process tree of `roots`: each root that runs and all its descendants, parents before children. A pid ≤ 1 (init,
 *  launchd) is never in it. The table is read once, before any kill: a child whose parent dies is moved to init and
 *  could not be found after. */
export function processTree(roots: number[], table: ProcessRow[]): number[] {
  const children = new Map<number, number[]>();
  for (const r of table) children.set(r.ppid, [...(children.get(r.ppid) ?? []), r.pid]);
  const running = new Set(table.map((r) => r.pid));
  const out: number[] = [];
  const seen = new Set<number>();
  const queue = roots.filter((p) => p > 1 && running.has(p));
  while (queue.length) {
    const pid = queue.shift()!;
    if (seen.has(pid) || pid <= 1) continue;
    seen.add(pid);
    out.push(pid);
    queue.push(...(children.get(pid) ?? []));
  }
  return out;
}

/** How the runner kills a tree: on Windows one `taskkill /T /F` per root (it walks the tree itself); elsewhere SIGKILL to
 *  each pid of the tree. */
export function killPlan(platform: string, roots: number[], tree: number[]): { taskkill: string[][] } | { signal: "SIGKILL"; pids: number[] } {
  if (platform === "win32") return { taskkill: roots.filter((p) => p > 1).map((p) => ["/PID", String(p), "/T", "/F"]) };
  return { signal: "SIGKILL", pids: tree };
}
