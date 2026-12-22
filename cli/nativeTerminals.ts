// The runner hosts its agents' terminals itself (deco.chat thread 44271470): the default of `deco-chat watch` since wave 2
// (cli/terminalHost.ts; `--terminals hc` is the other host). Each agent runs in a PTY of Bun
// (`Bun.spawn({ terminal })`), and a headless xterm (`@xterm/headless`) keeps its screen, so the runner reads menus and
// the trust question the way it read them from herdr-core. A file per terminal in ~/.deco-chat/terminals/ says what runs
// (pid, room, folder, state), for people and for `deco-chat attach`.
// Limits:
// - The PTYs live in the runner's process. When the runner ends (an update of the CLI, `watch` stopped), its agents end
//   too, and its next start opens them again with --resume (the conversation is kept).
// - Bun only (the PTY is Bun's).
// Windows (ConPTY, Bun 1.3.14 or newer) differs in three ways: a program there does not end with SIGHUP, so its process
// tree is ended with taskkill, and before the PTY closes (closing first can block until Windows 11 24H2); what an npm `.cmd`
// runs is started without cmd.exe; and ConPTY asks its terminal for win32 key records, which an attached terminal must not see.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { randomBytes } from "node:crypto";
import { menuOf } from "./menu";
import { olderVersion } from "./versionOrder";
import type { RunSpec, TerminalInfo, TerminalRow, Terminals } from "./terminals";

/** The parts of Bun's PTY that this file uses (the CLI is type-checked for Node, without Bun's types). */
type BunPty = {
  write(data: string | Uint8Array): number;
  resize(cols: number, rows: number): void;
  close(): void;
};
type BunProc = {
  pid: number;
  terminal?: BunPty;
  exited: Promise<number>;
  exitCode: number | null;
  signalCode: string | null;
  kill(signal?: string | number): void;
};
type BunSpawn = (
  argv: string[],
  o: {
    cwd: string;
    env: Record<string, string | undefined>;
    terminal: { cols: number; rows: number; name: string; data: (t: BunPty, d: Uint8Array) => void };
  },
) => BunProc;

/** Bun's spawn with a PTY, or null when this runtime has none (Node, or a Bun without `terminal`). */
export function bunPtySpawn(): BunSpawn | null {
  const bun = (globalThis as { Bun?: { spawn?: unknown; Terminal?: unknown } }).Bun;
  return bun && typeof bun.spawn === "function" && typeof bun.Terminal === "function"
    ? (bun.spawn as BunSpawn).bind(bun)
    : null;
}

/** Why native terminals cannot run here, or null when they can. */
export function nativeUnsupported(): string | null {
  const version = process.versions.bun;
  if (!version) return "native terminals need the Bun runtime (Bun.Terminal)";
  return bunLacksPty(version, !!bunPtySpawn());
}

/** Why this Bun has no PTY that works here, or null. `terminal`: it has `Bun.Terminal`. On Windows the class was there
 *  before it worked: ConPTY came in 1.3.14 (oven-sh/bun#29522). */
export function bunLacksPty(version: string, terminal: boolean, platform: string = process.platform): string | null {
  const min = platform === "win32" ? "1.3.14" : "1.3.5";
  return !terminal || olderVersion(version, min) ? `Bun ${version} has no PTY (native terminals need Bun ${min} or newer)` : null;
}

/** ConPTY's request for win32 key records (`ESC [ ? 9001 h`). An attached Windows Terminal would obey, and Ctrl-] would
 *  no longer come as its byte. */
const WIN32_INPUT = Buffer.from("\x1b[?9001h");
export function withoutWin32Input(d: Uint8Array): Uint8Array {
  let b = Buffer.from(d);
  for (let i = b.indexOf(WIN32_INPUT); i >= 0; i = b.indexOf(WIN32_INPUT))
    b = Buffer.concat([b.subarray(0, i), b.subarray(i + WIN32_INPUT.length)]);
  return b;
}

/** What an npm `.cmd` shim runs: its script or program, relative to the shim's folder; null when it is no npm shim. */
export function shimTarget(shim: string): string | null {
  return /"%~?dp0%?\\?([^"%]+\.(?:[cm]?js|exe))"\s+%\*/i.exec(shim)?.[1] ?? null;
}

/** The command line that Windows can start. An npm install of Claude Code or Codex is a `.cmd`, which only cmd.exe runs,
 *  and cmd.exe would read the quotes in Codex's arguments again: so what the shim runs is started without it. */
export function windowsArgv(argv: string[]): string[] {
  const [file = "", ...args] = argv;
  if (!/\.cmd$/i.test(file)) return argv;
  const target = shimTarget(readFileSync(file, "utf8"));
  if (!target) throw new Error(`${file} is not an npm program that the runner can start`);
  const path = join(dirname(file), target);
  if (/\.exe$/i.test(path)) return [path, ...args];
  const node = join(dirname(file), "node.exe"); // the shim takes this one first
  return [existsSync(node) ? node : "node", path, ...args];
}

/** End these programs and what they started. */
function hangUp(procs: BunProc[]): void {
  if (!procs.length) return;
  if (process.platform === "win32") {
    try {
      execFileSync("taskkill", ["/T", "/F", ...procs.flatMap((p) => ["/PID", String(p.pid)])], { stdio: "ignore", windowsHide: true, timeout: 10_000 });
    } catch {} // one that is gone already is an error too
    return;
  }
  for (const p of procs)
    try {
      p.kill("SIGHUP");
    } catch {}
}

/** A question on the screen with no numbered options: Claude Code's "Trust this folder?" (`❯ No, exit` / `Yes, I trust
 *  this folder`, "enter to confirm · esc to cancel"). */
const CONFIRM = /enter to confirm|Yes, I trust this folder|Do you trust the (files|contents) (in|of) this/i;

/** The agent's state from its screen: a menu or a question waits for an answer (`blocked`), "esc to interrupt" is on
 *  while Claude Code and Codex work (`working`), else `idle`. */
export function screenStatus(screen: string): "idle" | "working" | "blocked" {
  if (menuOf(screen) || CONFIRM.test(screen)) return "blocked";
  if (/esc to interrupt/i.test(screen)) return "working";
  return "idle";
}

/** Key names (hc's) as the bytes a terminal sends; anything else is typed as it is. */
export const KEYS: Record<string, string> = {
  enter: "\r",
  esc: "\x1b",
  escape: "\x1b",
  tab: "\t",
  up: "\x1b[A",
  down: "\x1b[B",
  right: "\x1b[C",
  left: "\x1b[D",
  backspace: "\x7f",
  space: " ",
  "ctrl-c": "\x03",
};

/** A native terminal's file in the registry (~/.deco-chat/terminals/<address>.json). */
export type RegistryEntry = {
  address: string;
  name: string;
  pid: number;
  room: string | null;
  agent_id: string | null;
  cwd: string;
  status: string;
  started_at: number;
  runner_pid: number;
};

/** An attached terminal: it hears the bytes, and the end. */
type Tap = { data: (d: Uint8Array) => void; end: () => void };

type Entry = {
  address: string;
  spec: RunSpec;
  labels: Record<string, string>;
  proc: BunProc;
  screen: HeadlessTerminal;
  status: string;
  started_at: number;
  /** Bytes from the PTY go to these too (an attached terminal), and the news of its end. */
  taps: Set<Tap>;
  /** Bytes that the screen got and has not drawn yet (xterm parses a moment later), oldest first. */
  undrawn: Uint8Array[];
};

/** The parts of @xterm/headless's Terminal that this file uses. */
type HeadlessTerminal = {
  cols: number;
  rows: number;
  write(data: string | Uint8Array, cb?: () => void): void;
  resize(cols: number, rows: number): void;
  onData(f: (d: string) => void): unknown;
  loadAddon(a: unknown): void;
  dispose(): void;
  buffer: {
    active: {
      baseY: number;
      length: number;
      getLine(y: number): { translateToString(trimRight?: boolean): string } | undefined;
    };
  };
};

export type NativeTerminals = Terminals & {
  /** The registry folder. */
  readonly dir: string;
  /** Wait until every PTY byte read so far is on its screen (tests, and a read right after a write). */
  flush(address: string): Promise<void>;
  /** Follow a terminal: its screen so far (ANSI, to repaint) and the bytes that are not on it yet (`undrawn`, to show
   *  after it), then every new byte, then its end. Returns the unfollow. */
  tap(address: string, data: (d: Uint8Array) => void, end?: () => void): { screen: string; undrawn: Uint8Array[]; off: () => void };
  /** Type raw bytes (an attached person's keys). */
  write(address: string, data: string | Uint8Array): void;
  /** Resize its PTY and screen. */
  resize(address: string, cols: number, rows: number): void;
  /** Hang up every terminal (the runner ends). */
  closeAll(): void;
};

/** The size of a terminal while nobody is attached. */
export const COLS = 120;
export const ROWS = 40;

/** Native terminals, with the registry in `dir`. Throws when this runtime has no PTY (see nativeUnsupported). */
export async function nativeTerminals(o: {
  dir: string;
  log?: (msg: string) => void;
}): Promise<NativeTerminals> {
  const spawn = bunPtySpawn();
  if (!spawn) throw new Error(nativeUnsupported() ?? "no PTY");
  const { Terminal } = (await import("@xterm/headless")) as unknown as {
    Terminal: new (o: Record<string, unknown>) => HeadlessTerminal;
  };
  const { SerializeAddon } = (await import("@xterm/addon-serialize")) as unknown as {
    SerializeAddon: new () => { serialize(o?: Record<string, unknown>): string };
  };
  mkdirSync(o.dir, { recursive: true, mode: 0o700 });
  // A file of an earlier runner: its PTYs ended with it (their programs got SIGHUP). The failsafe sweep of the runner
  // kills what may be left of them.
  let stale = 0;
  for (const f of readdirSync(o.dir))
    if (f.endsWith(".json")) {
      rmSync(join(o.dir, f), { force: true });
      stale++;
    }
  if (stale) o.log?.(`native terminals: removed ${stale} file(s) of an earlier runner from ${o.dir}`);
  const live = new Map<string, Entry>();
  const serializers = new Map<string, { serialize(o?: Record<string, unknown>): string }>();
  const file = (address: string) => join(o.dir, `${address}.json`);
  const save = (e: Entry) => {
    const entry: RegistryEntry = {
      address: e.address,
      name: e.spec.name,
      pid: e.proc.pid,
      room: e.labels["deco-chat.room"] ?? null,
      agent_id: e.labels["deco-chat.agent"] ?? null,
      cwd: e.spec.cwd,
      status: e.status,
      started_at: e.started_at,
      runner_pid: process.pid,
    };
    try {
      writeFileSync(file(e.address), JSON.stringify(entry, null, 2), { mode: 0o600 });
    } catch {}
  };
  const drop = (address: string) => {
    const e = live.get(address);
    if (!e) return;
    live.delete(address);
    serializers.delete(address);
    try {
      e.proc.terminal?.close();
    } catch {}
    e.screen.dispose();
    rmSync(file(address), { force: true });
    for (const t of [...e.taps]) t.end();
  };
  const must = (address: string) => {
    const e = live.get(address);
    if (!e) throw new Error(`no terminal ${address}`);
    return e;
  };
  const text = (e: Entry, lines: number) => {
    const b = e.screen.buffer.active;
    const rows: string[] = [];
    for (let y = b.baseY; y < b.baseY + e.screen.rows && y < b.length; y++)
      rows.push(b.getLine(y)?.translateToString(true) ?? "");
    while (rows.length && !rows[rows.length - 1]!.trim()) rows.pop();
    return rows.slice(-lines).join("\n");
  };
  /** Write keys one by one, a moment apart: a TUI reads a burst of keys as one paste. */
  const type = (e: Entry, chunks: string[]) => {
    chunks.forEach((c, i) =>
      setTimeout(() => {
        if (live.get(e.address) === e) e.proc.terminal?.write(c);
      }, i * 60),
    );
  };
  const env = (more: Record<string, string> = {}) => {
    const out: Record<string, string | undefined> = { ...process.env, TERM: "xterm-256color", ...more };
    // The runner's own variables are not the agent's (an agent is not the runner, and not inside herdr-core).
    for (const k of ["HC_TERMINAL_ID", "HC_TERMINAL_SOCKET", "HC_SCOPE", "DECO_CHAT_RUNNER", "DECO_CHAT_TERMINALS"])
      delete out[k];
    return out;
  };
  const self: NativeTerminals = {
    kind: "native",
    dir: o.dir,
    run(spec) {
      const address = `pty-${randomBytes(4).toString("hex")}`;
      const screen = new Terminal({ cols: COLS, rows: ROWS, scrollback: 2000, allowProposedApi: true });
      const serializer = new SerializeAddon();
      screen.loadAddon(serializer);
      const taps = new Set<Tap>();
      const undrawn: Uint8Array[] = [];
      const win = process.platform === "win32";
      const proc = spawn(win ? windowsArgv(spec.argv) : spec.argv, {
        cwd: spec.cwd,
        env: env(spec.env),
        terminal: {
          cols: COLS,
          rows: ROWS,
          name: "xterm-256color",
          data: (_t, d) => {
            if (win) d = withoutWin32Input(d);
            undrawn.push(d);
            screen.write(d, () => void undrawn.shift());
            for (const t of taps) t.data(d);
          },
        },
      });
      // The program's questions to its terminal (cursor position, colors): the headless screen answers them while
      // nobody is attached; an attached terminal answers them itself.
      screen.onData((d) => {
        if (!taps.size && live.has(address)) proc.terminal?.write(d);
      });
      const e: Entry = { address, spec, labels: { ...spec.labels }, proc, screen, status: "idle", started_at: Date.now(), taps, undrawn };
      live.set(address, e);
      serializers.set(address, serializer);
      save(e);
      // It ends when its program ends (hc's --rm).
      void proc.exited.then(() => {
        if (live.get(address) === e) drop(address);
      });
      return { address };
    },
    ls() {
      const rows: TerminalRow[] = [];
      for (const e of live.values()) {
        const status = screenStatus(text(e, ROWS));
        if (status !== e.status) {
          e.status = status;
          save(e);
        }
        rows.push({ address: e.address, name: e.spec.name, agent: e.spec.agent ?? null, cwd: e.spec.cwd, state: "live", status });
      }
      return rows;
    },
    get(address): TerminalInfo {
      const e = must(address);
      return { pid: e.proc.pid, foreground: null, labels: { ...e.labels }, cwd: e.spec.cwd, exit_code: e.proc.exitCode, signal: e.proc.signalCode };
    },
    read: (address, lines) => text(must(address), lines),
    keys(address, ...keys) {
      type(must(address), keys.map((k) => KEYS[k.toLowerCase()] ?? k));
    },
    send(address, line) {
      // The text, then Enter a moment later: Claude Code takes text and Enter in one burst as a pasted line.
      type(must(address), [line, "\r"]);
    },
    label(address, label) {
      const e = must(address);
      const i = label.indexOf("=");
      if (i <= 0) throw new Error(`label ${label}: key=value`);
      e.labels[label.slice(0, i)] = label.slice(i + 1);
      save(e);
    },
    kill(address) {
      hangUp([must(address).proc]);
      drop(address);
    },
    flush: (address) => new Promise((r) => must(address).screen.write("", r)),
    tap(address, data, end = () => {}) {
      const e = must(address);
      const t: Tap = { data, end };
      e.taps.add(t);
      return { screen: serializers.get(address)?.serialize() ?? "", undrawn: [...e.undrawn], off: () => void e.taps.delete(t) };
    },
    write: (address, data) => void must(address).proc.terminal?.write(data),
    resize(address, cols, rows) {
      const e = must(address);
      if (cols < 2 || rows < 2 || (cols === e.screen.cols && rows === e.screen.rows)) return;
      e.proc.terminal?.resize(cols, rows);
      e.screen.resize(cols, rows);
    },
    closeAll() {
      hangUp([...live.values()].map((e) => e.proc));
      for (const address of [...live.keys()]) drop(address);
    },
  };
  return self;
}
