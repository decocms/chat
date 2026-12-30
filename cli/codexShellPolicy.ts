import { execFileSync, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { agentCmd } from "./winShim";

/** Ask Codex for the effective config in the launch directory, including project overrides. */
export function readCodexIncludeOnly(binary: string, cwd: string): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, ["app-server"], { cwd, stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
    const lines = createInterface({ input: child.stdout });
    let finished = false;
    const finish = (error?: Error, patterns: string[] = []) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      lines.close();
      child.kill();
      if (error) reject(error);
      else resolve(patterns);
    };
    const unavailable = () => finish(new Error("could not read the Codex shell environment policy"));
    const timer = setTimeout(unavailable, 5_000);
    child.once("error", unavailable);
    child.once("exit", unavailable);
    child.stdin.on("error", unavailable);
    const send = (message: object) => child.stdin.write(JSON.stringify(message) + "\n");
    lines.on("line", (line) => {
      try {
        const message = JSON.parse(line);
        if (message.id === 1 && message.result) {
          send({ method: "initialized" });
          send({ id: 2, method: "config/read", params: { cwd, includeLayers: false } });
        } else if (message.id === 2 && message.result?.config) {
          const patterns = message.result.config.shell_environment_policy?.include_only;
          if (patterns == null) finish();
          else if (Array.isArray(patterns) && patterns.every((p) => typeof p === "string")) finish(undefined, patterns);
          else unavailable();
        } else if (message.error && (message.id === 1 || message.id === 2)) unavailable();
      } catch {
        unavailable();
      }
    });
    send({ id: 1, method: "initialize", params: { clientInfo: { name: "deco-chat", version: "1.0" } } });
  });
}

/** Codex's own flags for each runner launch. Codex 0.171+ stops at "Update available" before the first prompt, and
 *  nobody answers it in the runner's terminal: the runner's Codex skips that check. */
export const CODEX_LAUNCH_ARGS = ["-c", "check_for_update_on_startup=false"];

export function codexShellArgs(vars: Record<string, string>, includeOnly: string[]): string[] {
  const args = Object.entries(vars).flatMap(([name, value]) => ["-c", `shell_environment_policy.set.${name}=${JSON.stringify(value)}`]);
  if (includeOnly.length && args.length) {
    const patterns = [...new Set([...includeOnly, ...Object.keys(vars)])];
    args.push("-c", `shell_environment_policy.include_only=${JSON.stringify(patterns)}`);
  }
  return args;
}

/** Codex 0.173+ runs a resumed conversation in its shared app-server daemon when one is up (any Codex starts it, the
 *  person's own too), and the daemon runs the conversation's commands with its own environment, not the terminal's. The
 *  runner's Codex then ran `deco-chat` without DECO_CHAT_AGENT_ID: it never bound its agent, the server turned the switch
 *  off after the starting limit (off_reason "bind") and the runner closed its terminal while it worked. A daemon that a
 *  runner's Codex started carries that agent's token instead: the failsafe sweep killed it, and every Codex session in it.
 *  `--no-daemon` keeps the agent's conversation in its own process, inside its terminal. Only when this Codex has the flag
 *  (an older one refuses an unknown flag): `help` is `codex resume --help`. */
export const codexDaemonArgs = (help: string): string[] => (/(^|\s)--no-daemon\b/.test(help) ? ["--no-daemon"] : []);

/** `codex resume --help` of this binary, "" when it does not answer. */
export function codexResumeHelp(binary: string): string {
  try {
    const a = agentCmd(binary, ["resume", "--help"]);
    return execFileSync(a.file, a.args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 10_000, windowsHide: true, shell: a.shell });
  } catch {
    return "";
  }
}
