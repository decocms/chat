// Who hosts the terminals of the runner's agents (deco.chat thread 44271470, wave 2). Native (cli/nativeTerminals.ts) is
// the default where Bun has a PTY; herdr-core's `hc` is the option `--terminals hc` / DECO_CHAT_TERMINALS=hc, and what
// is left where native cannot run. And the step between the two: an hc terminal of the runner closes before the runner
// opens that agent in its own terminal, else the agent runs twice.
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import type { TerminalRow, Terminals } from "./terminals";

export type HostKind = "native" | "hc";

/** What the person asked for: `--terminals <x>`, else DECO_CHAT_TERMINALS. null: nothing, so the default. `unknown`: a
 *  value that is neither (it counts as nothing, and the log says so). */
export function askedHost(flag: unknown, env: string | undefined): { asked: HostKind | null; unknown?: string } {
  const v = flag === undefined ? (env ?? "") : flag === true ? "(no value)" : String(flag);
  if (v === "native" || v === "hc") return { asked: v };
  return v ? { asked: null, unknown: v } : { asked: null };
}

export type HostChoice =
  | { kind: HostKind; level: "info" | "warn"; why: string }
  /** Neither can run. */
  | { kind: null; why: string };

/** The host to use. `native`: why native terminals cannot run here, null when they can. `hc`: herdr-core's program, ""
 *  when there is none. A warning is a choice that is not what the person asked for. */
export function chooseHost(o: { asked: HostKind | null; native: string | null; hc: string }): HostChoice {
  if (o.asked === "hc") {
    if (o.hc) return { kind: "hc", level: "info", why: "terminals: herdr-core (hc), as asked" };
    if (!o.native)
      return { kind: "native", level: "warn", why: "terminals: native, because herdr-core (hc) was asked for and is not on this computer" };
    return { kind: null, why: `herdr-core (hc) was asked for and is not on this computer, and ${o.native}` };
  }
  if (!o.native) return { kind: "native", level: "info", why: "terminals: native (the runner hosts its agents' terminals itself)" };
  if (o.hc)
    return { kind: "hc", level: o.asked === "native" ? "warn" : "info", why: `terminals: herdr-core (hc), because ${o.native}` };
  return { kind: null, why: `${o.native}, and herdr-core (hc) is not on this computer` };
}

/** Why the `bun` at `bin` cannot host native terminals, or null when it can. It asks that Bun (an old one has no PTY). */
export function bunUnsupported(bin: string): string | null {
  // tmpdir: `bun -e` reads the .env and bunfig.toml of the folder that it runs in.
  const r = spawnSync(bin, ["-e", 'console.log(Bun.version, typeof Bun.Terminal === "function")'], {
    cwd: tmpdir(),
    encoding: "utf8",
    timeout: 10_000,
    windowsHide: true,
  });
  const m = /^(\S+) (true|false)\s*$/.exec(r.stdout ?? "");
  if (r.status !== 0 || !m) return `the Bun at ${bin} did not start`;
  return m[2] === "true" ? null : `Bun ${m[1]} has no PTY (native terminals need Bun 1.3.5 or newer)`;
}

/** Close the runner's terminals in herdr-core, before native terminals open the same agents: `/exit` first (the
 *  conversation is kept, and the runner opens it again with --resume), a kill after `patience`. Only the terminals that
 *  `own` says are the runner's; any other one is left alone. `false`: hc did not say what is left, so an agent may still
 *  run there. */
export async function retireHcTerminals(o: {
  hc: Terminals;
  own: (t: TerminalRow) => boolean;
  log: (level: "info" | "warn", msg: string) => void;
  sleep: (ms: number) => Promise<unknown>;
  patience?: number;
  poll?: number;
}): Promise<boolean> {
  const poll = o.poll ?? 2_000;
  /** null: hc did not answer. */
  const own = () => {
    try {
      return o.hc.ls().filter((t) => t.state === "live" && o.own(t));
    } catch {
      return null;
    }
  };
  const first = own();
  if (!first) {
    o.log("warn", "native terminals: herdr-core (hc) did not say which terminals it has");
    return false;
  }
  if (!first.length) return true;
  o.log(
    "info",
    `native terminals: closing ${first.length} terminal(s) of herdr-core first (${first.map((t) => t.address).join(", ")}); this runner opens them again with their conversation`,
  );
  for (const t of first)
    try {
      if (t.agent === "claude-code" || t.agent === "codex") o.hc.send(t.address, "/exit");
      else o.hc.kill(t.address);
    } catch {}
  let left = first;
  for (let waited = 0; waited < (o.patience ?? 20_000); waited += poll) {
    left = own() ?? left; // no answer: what was there is still there
    if (!left.length) return true;
    for (const t of left)
      try {
        // "Background work is running" (its listener) asks to confirm the exit.
        if (/Background work is running/.test(o.hc.read(t.address, 15))) o.hc.keys(t.address, "enter");
      } catch {}
    await o.sleep(poll);
  }
  left = own() ?? left;
  for (const t of left)
    try {
      o.hc.kill(t.address);
      o.log("warn", `native terminals: herdr-core terminal ${t.address} did not exit in time, killed it`);
    } catch {}
  return own()?.length === 0;
}
