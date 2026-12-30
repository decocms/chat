// The runner's terminal host behind one interface (deco.chat thread 44271470, "herdr: remover dependência"). The runner
// (`deco-chat herdr --core`) opens each agent in a terminal, reads its screen, types into it and kills it. Up to now it
// called herdr-core's `hc` for each of these. `Terminals` has the same operations, so the runner does not care who
// hosts the terminals: herdr-core or the runner's own PTYs.

/** A live terminal, as `ls` lists it (hc's own fields). */
export type TerminalRow = {
  address: string;
  name?: string | null;
  /** The agent program running in it, when the host knows it: `claude-code` or `codex`. */
  agent?: string | null;
  cwd?: string;
  /** `live` while it runs. */
  state?: string;
  /** The agent's state: `idle`, `working`, `blocked` or `done`. */
  status?: string | null;
};

/** One terminal in detail (`get`). */
export type TerminalInfo = {
  pid?: unknown;
  foreground?: { pid?: unknown } | null;
  labels?: Record<string, string>;
  exit_code?: unknown;
  exitCode?: unknown;
  exit?: unknown;
  signal?: unknown;
  [k: string]: unknown;
};

/** What `run` opens. */
export type RunSpec = {
  name: string;
  cwd: string;
  labels: Record<string, string>;
  argv: string[];
  /** The agent program it runs (`claude-code` or `codex`): a native host reports it in `ls`; hc finds it itself. */
  agent?: string;
};

/** The runner's terminal host. Every call is synchronous and throws when the host fails. */
export interface Terminals {
  /** `hc` or `native`: for the logs and for what only one host does (the Herdr app's spaces). */
  readonly kind: "hc" | "native";
  /** Open a terminal that runs `argv` in `cwd`. It ends when its program ends. */
  run(spec: RunSpec): { address: string };
  /** The live terminals. */
  ls(): TerminalRow[];
  /** As `ls`, but it throws when any host does not answer: for the failsafe sweep, which kills what is not in it. */
  inventory?(): TerminalRow[];
  /** One terminal: its pid, its labels and, after it ended, its exit. */
  get(address: string): TerminalInfo;
  /** The last `lines` lines of its screen, as text. */
  read(address: string, lines: number): string;
  /** Press keys: names (`enter`, `up`, `down`, `esc`, `tab`) or literal text (`1`). */
  keys(address: string, ...keys: string[]): void;
  /** Type a line of text and Enter. */
  send(address: string, text: string): void;
  /** Add a label (`key=value`). */
  label(address: string, label: string): void;
  /** End the terminal and its program. */
  kill(address: string): void;
}

/** Runs hc with these arguments and returns its stdout (throws on a non-zero exit, with stderr). */
export type HcExec = (args: string[]) => string;

/** herdr-core's terminals, through the `hc` binary. `exec` runs hc; `--json` is added after the command. `strict`: `ls` and
 *  `get` throw on an answer that is not one, so the runner does not take it for "no terminals". */
export function hcTerminals(exec: HcExec, strict = false): Terminals {
  const hc = (...args: string[]): Record<string, unknown> => {
    // --json right after the command: at the end it went past `run`'s `--`, into the agent's own arguments.
    const out = exec([args[0]!, "--json", ...args.slice(1)]);
    try {
      const j: unknown = JSON.parse(out);
      if (j && typeof j === "object" && !Array.isArray(j))
        return j as Record<string, unknown>;
    } catch {}
    if (strict && (args[0] === "ls" || args[0] === "get")) throw new Error(`herdr gave no answer to ${args[0]}`);
    return {};
  };
  return {
    kind: "hc",
    run: (s) => {
      const r = hc(
        "run",
        "--bg",
        "--name",
        s.name,
        "--cwd",
        s.cwd,
        ...Object.entries(s.labels).flatMap(([k, v]) => [
          "--label",
          `${k}=${v}`,
        ]),
        "--no-parent",
        "--outlive-parent",
        "--rm",
        "--",
        ...s.argv,
      );
      return { address: String(r.address ?? s.name) };
    },
    ls: () => {
      const t = hc("ls").terminals;
      if (Array.isArray(t)) return t as TerminalRow[];
      if (strict) throw new Error("herdr gave no list of terminals");
      return [];
    },
    get: (address) => hc("get", address) as TerminalInfo,
    read: (address, lines) =>
      String(hc("read", address, "--lines", String(lines)).text ?? ""), // raw-text: a terminal result, not a message
    keys: (address, ...keys) => void hc("keys", address, ...keys),
    send: (address, text) => void hc("send", address, text),
    label: (address, label) => void hc("label", address, label),
    kill: (address) => void hc("kill", address),
  };
}
