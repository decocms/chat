import { closeSync, openSync, readdirSync, readSync, realpathSync, statSync } from "node:fs";
import { join } from "node:path";

/** Brief wakes are consumed by the server once, so each response is a new event. */
export function codexNewsKey(
  rooms: readonly { room_id: string; brief?: boolean; last_id?: number; new_messages?: number }[],
  briefEventId: () => string,
): string {
  return JSON.stringify(rooms.map((room) =>
    room.brief ? [room.room_id, "brief", briefEventId()] : [room.room_id, room.last_id ?? room.new_messages],
  ));
}

/** Delay after a Codex wake has already been queued but the no-socket MCP fallback still sees it unread. */
export function codexWakeFallbackDelay(key: string, sent: string, sentAt: number, now: number): number {
  return key === sent && now - sentAt <= 10 * 60_000 ? 60_000 : 2_000;
}

/** A failed queue attempt owns the current notice until it can be delivered.
 * Polling first would replace it, and the server already consumed one-shot wakes. */
export async function deliverCodexWake(
  retryPending: boolean,
  poll: () => Promise<boolean>,
  deliver: () => Promise<boolean>,
): Promise<boolean> {
  return (retryPending || await poll()) && await deliver();
}

/** The pid that the hub watches for this listen's session (src/agentPresence.ts). A Claude's listen gives its Claude.
 * The detached Codex listener gives the Codex pid that the foreground listen found (--codex-pid): a listener that
 * dies or is replaced does not end the session, only the end of the Codex does. Without a valid pid (an older hub
 * that does not pass it, or no Codex ancestor), it gives its own pid. */
export function listenerPresencePid(
  wake: boolean,
  codexPid: string | undefined,
  self: number,
  claude: () => number,
): number {
  if (!wake) return claude();
  const pid = Number(codexPid);
  return Number.isSafeInteger(pid) && pid > 1 ? pid : self;
}

/** The arguments of the detached Codex listener (`listen --codex-wake <thread> ...`): the same for the hub's
 * /codex-listen (a foreground listen inside Codex asked for it) and for the runner, which starts it itself for a
 * Codex it runs. A resumed Codex often took "listen to the room" as already done and never ran listen: no listener,
 * no presence, and the next desired list without it closed its terminal. */
export const codexListenerArgs = (thread: string, opts: ListenerOpts, codexPid?: unknown) =>
  wakeListenerArgs("codex", thread, opts, codexPid);

export type ListenerOpts = { room?: unknown; model?: unknown; role?: unknown; take?: unknown };
/** The arguments of a detached listener, of a Codex thread or an OpenCode session. */
export function wakeListenerArgs(
  kind: "codex" | "opencode",
  session: string,
  opts: ListenerOpts,
  pid?: unknown,
): string[] {
  const args = ["listen", `--${kind}-wake`, session];
  for (const [key, value] of Object.entries(opts))
    if (typeof value === "string") args.push("--" + key + "=" + value);
  // The Codex or OpenCode process the listener belongs to: the listener registers it with the hub, so the session lives
  // as long as that process, not as long as one listener process.
  if (Number.isSafeInteger(pid) && (pid as number) > 1)
    args.push(`--${kind}-pid=${pid}`);
  return args;
}

/** The Codex process in a terminal's process tree: the first process named `codex` (or as `program` says), from the terminal's own pids
 * (its program and its foreground) down through their children, breadth first. */
export function codexPidIn(
  rows: readonly { pid: number; ppid: number; comm: string }[],
  roots: readonly number[],
  program = /(^|[\\/])codex(\.exe)?$/i,
): number | undefined {
  const seen = new Set<number>();
  const queue = roots.filter((pid) => Number.isSafeInteger(pid) && pid > 1);
  while (queue.length) {
    const pid = queue.shift()!;
    if (seen.has(pid)) continue;
    seen.add(pid);
    const row = rows.find((r) => r.pid === pid);
    if (row && program.test(row.comm.trim())) return pid;
    for (const r of rows) if (r.ppid === pid) queue.push(r.pid);
  }
  return undefined;
}

/** A Codex that a person has open, from the lines of `ps -axo command=`: the desktop app, or a `codex` program (also
 * run by node) whose subcommand is not a background one. The app-server daemon, which runs the queued turns, stays up
 * after the person closes Codex, so it does not count. Only the program and its subcommand are read, not the rest of
 * the line: the runner opens `codex resume <thread> "<prompt>"` and that prompt says `deco-chat listen`, so reading the
 * whole line took every runner Codex for a deco-chat process, and its listener left every 15 minutes (Dec 2026). */
export function codexOpenIn(commands: readonly string[]): boolean {
  return commands.some((line) => {
    if (/Codex\.app\/Contents\/MacOS\//.test(line)) return true;
    const words = line.trim().split(/\s+/);
    const at = words.slice(0, 2).findIndex((word) => /(^|\/)codex$/.test(word));
    if (at < 0 || /app-server|exec-server|code-mode/.test(words[at])) return false;
    return !/^(app-server|exec-server|code-mode|queue|exec|e|mcp|plugin|features|login|doctor)$/.test(words[at + 1] ?? "");
  });
}

/** A Codex's first rollout line, read with at most this many bytes (its session_meta also holds the instructions). */
const META_BYTES = 1 << 20;
const sameFolder = (a: string, b: string) => {
  if (a === b) return true;
  try {
    return realpathSync(a) === realpathSync(b);
  } catch {
    return false;
  }
};

/** The session_meta payload of a rollout's first record, read with a bounded read: rollouts reach GBs, and a whole-file
 *  readFileSync throws above V8's max string size. Undefined when the file can't be read or its first record isn't a
 *  session_meta. */
export function codexSessionMeta(
  file: string,
): { id?: unknown; session_id?: unknown; source?: unknown; cwd?: unknown; timestamp?: unknown } | undefined {
  try {
    const fd = openSync(file, "r");
    const buf = Buffer.alloc(META_BYTES);
    const n = readSync(fd, buf, 0, META_BYTES, 0);
    closeSync(fd);
    const line = JSON.parse(buf.subarray(0, n).toString("utf8").split("\n")[0]);
    return line?.type === "session_meta" ? line.payload : undefined;
  } catch {
    return undefined;
  }
}

/** A turn can also have a different session_id. Only a spawned thread is a delegate. */
export function codexDelegate(meta: { source?: unknown } | undefined): boolean {
  const source = meta?.source;
  if (!source || typeof source !== "object" || !("subagent" in source)) return false;
  const child = source.subagent;
  return !!child && typeof child === "object" && "thread_spawn" in child && !!child.thread_spawn;
}

/** The durable root thread of a thread whose rollout session_meta is `meta`: payload.session_id when it is present and
 *  differs from the thread id (a fork), else the thread id itself (the root's session_id === id). */
export function codexRootOf(
  tid: string,
  meta: { session_id?: unknown } | undefined,
): string {
  const root = meta?.session_id;
  return typeof root === "string" && /^[\w-]{8,80}$/.test(root) && root !== tid
    ? root
    : tid;
}

/** True when a `codex queue` error is permanent (the thread is gone for good), not transient: the real error for an
 *  unloaded fork is `thread/queue/add failed: ... unloaded spawned sub-agents (code -32600)`. The generic
 *  `thread/queue/add failed` prefix is NOT matched: a daemon restart or lock contention produces it transiently. */
/** The line the detached Codex wake-listener logs (stderr, ~/.deco-chat/codex-wake.log) when the server rejects its
 * session (removed, evicted or unlinked) and it exits. It printed nothing, so the runner restarted it 166 times in a
 * row (14/12/2026) with no hint why. Undefined when the answer is not a rejection. */
export function codexWakeRejection(
  out: { removed?: boolean; evicted?: boolean; unlinked?: boolean; error?: string; name?: string },
  now: Date = new Date(),
): string | undefined {
  const reason = out.removed ? "removed" : out.evicted ? "evicted" : out.unlinked ? "unlinked" : undefined;
  if (!reason) return undefined;
  const clean = (s: string, n: number) => s.replace(/[\p{Cc}`]/gu, " ").slice(0, n);
  const detail = [
    out.name ? `name=${clean(out.name, 80)}` : "",
    out.error ? `error=${clean(out.error, 400)}` : "",
  ].filter(Boolean).join(" ");
  return `${now.toISOString()} server rejected this wake-listener: ${reason}${detail ? ` (${detail})` : ""}; exiting\n`;
}

export const codexWakePermanent = (s: string) =>
  /-32600|unloaded spawned sub-agent|no such thread/i.test(s);

/** The thread of a new Codex conversation that the runner opened (no `codex resume`): it knows no thread id, so it
 * looks in ~/.codex/sessions/YYYY/MM/DD for a rollout whose session_meta says the terminal's folder (cwd) and a start
 * at or after the launch (less a few seconds of clock skew). The first such rollout after the launch is its thread; an
 * older rollout, one of another folder and a thread in `taken` (another terminal's) are not. Undefined until Codex
 * writes it. Without a thread the runner cannot start the Codex's detached listener (ensureCodexListener). */
export function freshCodexThread(
  sessions: string,
  cwd: string,
  since: number,
  taken: ReadonlySet<string> = new Set(),
  now = Date.now(),
): string | undefined {
  if (!(since > 0)) return undefined;
  const from = since - 5_000;
  const days = new Set<string>();
  for (let t = from - 864e5; t <= now + 864e5; t += 864e5 / 2) {
    const d = new Date(t);
    days.add(
      join(
        sessions,
        String(d.getFullYear()),
        String(d.getMonth() + 1).padStart(2, "0"),
        String(d.getDate()).padStart(2, "0"),
      ),
    );
  }
  let best: { id: string; at: number } | undefined;
  for (const dir of days) {
    let names: string[];
    try {
      names = readdirSync(dir);
    } catch {
      continue;
    }
    for (const name of names) {
      if (!/^rollout-.*\.jsonl$/.test(name)) continue;
      const file = join(dir, name);
      try {
        if (statSync(file).mtimeMs < from) continue;
      } catch {
        continue;
      }
      const meta = codexSessionMeta(file);
      if (!meta) continue;
      const id = typeof meta?.id === "string" ? meta.id : "";
      const at = Date.parse(String(meta?.timestamp ?? ""));
      if (!/^[\w-]{8,80}$/.test(id) || taken.has(id) || !(at >= from)) continue;
      if (typeof meta?.cwd !== "string" || !sameFolder(meta.cwd, cwd)) continue;
      if (!best || at < best.at) best = { id, at };
    }
  }
  return best?.id;
}
