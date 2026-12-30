// Which host opens the terminals of new agent sessions (product owner, Dec 2026, deco.chat thread 44271470): the `hc`
// (herdr) on the person's PATH, else the runner's own PTYs (cli/nativeTerminals.ts). The person's choice always wins:
// `deco-chat watch --terminals hc|native`, or DECO_CHAT_TERMINALS. An `hc` that is not on PATH (the one the deco.chat app
// ships) is only the last resort. A session that runs keeps its host: a native runner also reads herdr's terminals.
import { spawnSync } from "node:child_process";
import { accessSync, constants, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { agentProgram, processTree, type ProcessRow } from "./killTree";
import { ownTerminal } from "./reconcile";
import type { TerminalRow, Terminals } from "./terminals";

export type HostKind = Terminals["kind"];

/** What the person asked for: `--terminals`, else DECO_CHAT_TERMINALS. null: nothing. `invalid`: neither host. */
export function askedTerminals(flag: unknown, env: string | undefined): { asked: HostKind | null; invalid?: string } {
  const value = flag ?? (env || undefined);
  if (value === undefined) return { asked: null };
  return value === "hc" || value === "native" ? { asked: value } : { asked: null, invalid: value === true ? "" : String(value) };
}

/** Each executable file `cmd` in `dirs`, in order. */
export function executables(cmd: string, dirs: string[]): string[] {
  return [...new Set(dirs)].filter(Boolean).flatMap((dir) => {
    const file = join(dir, cmd);
    try {
      if (!statSync(file).isFile()) return [];
      accessSync(file, constants.X_OK);
      return [file];
    } catch {
      return [];
    }
  });
}

/** Where the person's login shell finds `cmd`, or "". An app opened from Finder has a short PATH, not the person's. */
export function loginShellFinds(cmd: string, shell: string): string {
  const r = spawnSync(shell, ["-ilc", `command -v ${cmd}`], {
    windowsHide: true,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    timeout: 8_000,
    killSignal: "SIGKILL", // an interactive shell ignores SIGTERM
  });
  const file = (r.stdout ?? "").split("\n").map((l) => l.trim()).filter((l) => l.startsWith("/")).pop() ?? "";
  return file && executables("", [file]).length ? file : "";
}

/** The Bun at `bin` has a PTY. `watch` can run under Node: then the runner gets this Bun. */
export function bunSupportsPty(bin: string): boolean {
  // tmpdir: `bun -e` reads the .env and bunfig.toml of the folder it runs in.
  const r = spawnSync(bin, ["-e", 'console.log(typeof Bun.Terminal === "function")'], {
    cwd: tmpdir(),
    encoding: "utf8",
    timeout: 10_000,
    windowsHide: true,
  });
  return r.status === 0 && r.stdout.trim() === "true";
}

/** `broken`: it does not answer (or it is another program named hc). `old`: it cannot open a terminal as the runner does. */
export type HcProblem = "broken" | "old" | null;

/** The arguments of `hc run` that the runner uses (cli/terminals.ts). */
const HC_RUN_ARGS = ["--bg", "--name", "--cwd", "--label", "--no-parent", "--outlive-parent", "--rm"];

/** What is wrong with this hc. `ls` starts herdr-core when it does not run, so a check that must change nothing (doctor)
 *  gives no `ls`. */
export function hcProblem(run: (args: string[]) => string, ls = true): HcProblem {
  try {
    const help = run(["run", "--help"]);
    if (ls) {
      const j = JSON.parse(run(["ls", "--json"])) as { terminals?: unknown } | null;
      if (!Array.isArray(j?.terminals)) return "broken";
    }
    return HC_RUN_ARGS.every((a) => help.includes(a)) ? null : "old";
  } catch {
    return "broken";
  }
}

export type HostChoice =
  /** `warn`: it is not the host that the rule or the person names first. */
  | { kind: HostKind; bin: string; warn?: string }
  /** `twice`: a host is here, but a new session could be the second one of an agent that runs in herdr. */
  | { kind: null; why: string; twice?: true };

/** The host for new sessions. */
export function chooseTerminalHost(o: {
  asked: HostKind | null;
  /** The hc on the person's PATH, or "". */
  installed: string;
  /** The hc that the app ships, or "". */
  shipped: string;
  problem: (hc: string) => HcProblem;
  /** The program that hosts native terminals, or why there is none. */
  native: () => { bin: string } | { why: string };
  /** The runner's agents run in herdr now. null: it cannot be known. */
  agentsInHerdr: () => boolean | null;
}): HostChoice {
  const herdr = (bin: string): HostChoice => {
    const p = o.problem(bin);
    if (p === "broken") return { kind: null, why: `herdr (${bin}) does not answer` };
    return p ? { kind: null, why: `herdr (${bin}) is too old for the runner: update it` } : { kind: "hc", bin };
  };
  if (o.asked === "hc") {
    const bin = o.installed || o.shipped;
    return bin ? herdr(bin) : { kind: null, why: "herdr (hc) was asked for and is not on this computer" };
  }
  const native = () => {
    const n = o.native();
    return "bin" in n ? { kind: "native" as const, bin: n.bin } : { kind: null, why: n.why };
  };
  if (o.asked === "native") return native();
  if (o.installed) {
    const p = o.problem(o.installed);
    if (!p) return { kind: "hc", bin: o.installed };
    // Agents that run in a herdr that does not answer would each run twice.
    const agents = p === "broken" && o.agentsInHerdr();
    if (agents !== false)
      return {
        kind: null,
        twice: true,
        why: `herdr (${o.installed}) does not answer, and ${agents ? "agents run in it" : "the process list could not be read, so agents may run in it"}`,
      };
    const n = native();
    if (n.kind)
      return { ...n, warn: `herdr (${o.installed}) ${p === "old" ? "is too old for the runner" : "does not answer"}: new sessions use native terminals` };
    return herdr(o.installed);
  }
  const n = native();
  if (n.kind) return n;
  return o.shipped ? herdr(o.shipped) : n;
}

/** herdr's own processes: its core and what holds its terminals. On macOS a core that an app started runs in a launchd
 *  job as `hc --hc-launchd <socket>`: its command line never says `serve`. */
const HERDR_CORE = /^(?:.*[\\/])?(?:hc|herdr-core)(?:\.exe)?\s+(?:serve\b|hold\b|--hc-launchd\s)/;

/** herdr runs here, and the runner's agents in it. null: it cannot be known, which is never "no". */
export type HerdrState = { runs: boolean | null; agents: boolean | null };

/** `marked`: pid → agent id, null when it could not be read. `self`: this process; a table without it is not complete. */
export function herdrState(table: ProcessRow[], marked: () => ReadonlyMap<number, string> | null, self: number): HerdrState {
  if (!table.some((r) => r.pid === self)) return { runs: null, agents: null };
  const core = table.filter((r) => HERDR_CORE.test(r.command ?? "")).map((r) => r.pid);
  if (!core.length) return { runs: false, agents: false };
  const under = new Set(processTree(core, table));
  const programs = table.filter((r) => under.has(r.pid) && agentProgram(r.command ?? ""));
  if (!programs.length) return { runs: true, agents: false };
  const agents = marked();
  return { runs: true, agents: agents && programs.some((r) => agents.has(r.pid)) };
}

/** Linux: the process table from /proc, for a computer with no `ps` (slim images have none). Without ages. */
export function procTable(): ProcessRow[] {
  try {
    return readdirSync("/proc").filter((d) => /^\d+$/.test(d)).flatMap((pid) => {
      try {
        // `pid (name) state ppid …`: the name can have spaces and parentheses.
        const [stat, ppid] = readFileSync(`/proc/${pid}/stat`, "utf8").replace(/^.*\)\s+/s, "").split(" ");
        const command = readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0").join(" ").trim();
        return [{ pid: Number(pid), ppid: Number(ppid), stat, command }];
      } catch {
        return []; // it ended
      }
    });
  } catch {
    return [];
  }
}

/** What a native runner does about herdr when it starts: `adopt` its sessions, `ignore` it (nothing of the runner can run
 *  there), or `wait`: it does not answer, and agents run there or may run there, so the runner would open each one twice. */
export function earlierSessions(o: HerdrState & { answers: () => boolean }): "adopt" | "ignore" | "wait" {
  if (o.runs === false) return "ignore"; // asking would start herdr-core
  if (o.answers()) return "adopt";
  return o.agents === false ? "ignore" : "wait";
}

export const isNativeAddress = (address: string): boolean => /^pty-[a-f0-9]+$/.test(address);

/** New sessions open in native terminals; the runner's sessions in herdr stay there until they end. */
export function nativeWithHerdr(native: Terminals, hc: Terminals): Terminals {
  const host = (address: string) => (isNativeAddress(address) ? native : hc);
  /** herdr had sessions of the runner the last time it answered (true until it does). */
  let kept = true;
  const herdr = () => {
    const rows = hc.ls();
    kept = rows.some((t: TerminalRow) => t.state === "live" && ownTerminal(t));
    return rows;
  };
  return {
    kind: "native",
    run: (spec) => native.run(spec),
    ls: () => {
      try {
        return [...herdr(), ...native.ls()];
      } catch (e) {
        // Unknown is not empty: a session there would open twice. With none there, herdr must not stop the native ones.
        if (kept) throw e;
        return native.ls();
      }
    },
    inventory: () => [...herdr(), ...native.ls()],
    get: (address) => host(address).get(address),
    read: (address, lines) => host(address).read(address, lines),
    keys: (address, ...keys) => host(address).keys(address, ...keys),
    send: (address, text) => host(address).send(address, text),
    label: (address, label) => host(address).label(address, label),
    kill: (address) => host(address).kill(address),
  };
}
