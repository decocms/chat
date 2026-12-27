// `deco-chat doctor`: what this computer has for deco.chat, one line each (✓ ok, ! works with a gap, ✗ missing, - not
// needed here), with the command that fixes each gap. --json prints the same checks, for the app and for agents. --fix
// installs what needs no sudo: Node.js in ~/.deco-chat/node (install.sh), Claude Code (Anthropic's own installer) and
// the deco-chat plugin in Claude Code and Codex, and the deco-chat skill in OpenCode. It names what it can't fix: the logins are the person's.
// Never a token or a file's contents: only paths, versions, and logged in or not.
import { execFile, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { ensureOpencodeSkill } from "./opencodeWake";
import { olderVersion } from "./versionOrder";
import { agentCmd } from "./winShim";

export type Status = "ok" | "warn" | "fail" | "skip";
/** What `--fix` can install. */
export type Fixer = "claude" | "node" | "claude-plugin" | "codex-plugin" | "opencode-skill";
export type Check = { id: string; status: Status; title: string; detail: string; fix?: string; fixer?: Fixer };

export type DoctorContext = {
  version: string;
  /** How this CLI got here, and what runs it. */
  install: { mode: "app" | "install.sh" | "npm" | "bun" | "source"; file: string; runtime: "node" | "bun" | "compiled" };
  /** ~/.deco-chat (DECO_CHAT_HOME). */
  home: string;
  origin: string;
  /** The deco.chat login: read from session.json by the CLI. Only the account's e-mail, never the token. */
  login: { state: "none" | "ok" | "expired" | "refused"; who?: string; origin?: string };
  hubPort: number | null;
  /** herdr-core's hc, or "". */
  hc: string;
  findAgent: (cmd: string) => string | undefined;
  /** The deco-chat plugin's version in Claude Code, or "". */
  claudePlugin: () => string;
  codexPlugin: () => boolean;
  /** The deco-chat skill in OpenCode's config folder: "" none, "old" another version's. */
  opencodeSkill: () => "" | "old" | "ok";
};

/** The minimum Codex for deco.chat (codex queue, plugin list --json). */
export const MIN_CODEX = "0.172.0";
/** The OpenCode that deco.chat was checked with (the service API that wakes a session, `--prompt` with `--session`). */
export const MIN_OPENCODE = "2.6.6";
const CLAUDE_INSTALL = "curl -fsSL https://claude.ai/install.sh | bash";
const HC_INSTALL = "curl -fsSL https://releases.herdr.dev/core/install.sh | sh";

const exe = (cmd: string) => (process.platform === "win32" ? [`${cmd}.exe`, `${cmd}.cmd`] : [cmd]);
/** The first `cmd` on PATH, or "". */
function onPath(cmd: string): string {
  for (const d of (process.env.PATH ?? "").split(delimiter))
    for (const n of exe(cmd)) if (d && existsSync(join(d, n))) return join(d, n);
  return "";
}

/** The Node.js that install.sh puts in ~/.deco-chat/node. */
export const userNode = (home = process.env.DECO_CHAT_HOME || join(homedir(), ".deco-chat")) =>
  join(home, "node", process.platform === "win32" ? "node.exe" : join("bin", "node"));
/** The Node.js that the plugin's hooks run: the one on PATH, else ~/.deco-chat/node's. "" when there is none. */
export function nodeBin(home?: string): string {
  const own = userNode(home);
  return onPath("node") || (existsSync(own) ? own : "");
}

/** Whether `git` can run without the macOS "install the developer tools" dialog. On a Mac without the Command Line
 *  Tools, /usr/bin/git is a stub that opens that dialog, and the CLI ran `git rev-parse` on every command. */
let gitMemo: boolean | undefined;
export function gitUsable(): boolean {
  if (gitMemo !== undefined) return gitMemo;
  const git = onPath("git");
  gitMemo = !!git && (process.platform !== "darwin" || git !== "/usr/bin/git" || macDevTools());
  return gitMemo;
}
/** The Command Line Tools (or Xcode) are there, so /usr/bin/git runs a real git. `xcode-select -p` only prints. */
function macDevTools(): boolean {
  if (existsSync("/Library/Developer/CommandLineTools/usr/bin/git")) return true;
  const r = spawnSync("/usr/bin/xcode-select", ["-p"], { encoding: "utf8", timeout: 3000 });
  const dir = r.status === 0 ? String(r.stdout).trim() : "";
  return !!dir && existsSync(join(dir, "usr", "bin", "git"));
}

/** `bin args`: its exit code and its stdout plus stderr. Never throws; -1 when it did not start or took too long. */
function run(bin: string, args: string[], timeout = 10_000): Promise<{ code: number; out: string }> {
  const a = agentCmd(bin, args);
  return new Promise((done) => {
    execFile(a.file, a.args, { encoding: "utf8", timeout, windowsHide: true, shell: a.shell }, (e, stdout, stderr) => {
      const err = e as (Error & { code?: unknown }) | null;
      done({ code: !err ? 0 : typeof err.code === "number" ? err.code : -1, out: `${stdout ?? ""}${stderr ?? ""}` });
    }).stdin?.end();
  });
}
const versionOf = async (bin: string) => /\d+\.\d+\.\d+/.exec((await run(bin, ["--version"])).out)?.[0] ?? "";
const major = (v: string) => Number.parseInt(v.replace(/^v/, ""), 10) || 0;
const tilde = (f: string) => (f.startsWith(homedir()) ? `~${f.slice(homedir().length)}` : f);

/** Where a new terminal (the login shell, as the runner opens each agent) finds `cmd`. "" when it finds none; undefined
 *  when it can't tell (Windows, no shell, too slow). */
async function loginShellPath(cmd: string): Promise<string | undefined> {
  if (process.platform === "win32") return undefined;
  const shell = process.env.SHELL || "/bin/sh";
  const r = await run(shell, ["-ilc", `command -v ${cmd}`], 8000);
  if (r.code === -1) return undefined;
  return r.out.split("\n").map((l) => l.trim()).filter((l) => l.startsWith("/")).pop() ?? "";
}

/** Whether a URL answers at all (any HTTP status). */
async function reach(url: string): Promise<string> {
  if (typeof fetch !== "function") return "this Node.js has no fetch (Node.js 18+ has it)";
  try {
    await fetch(url, { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(8000) });
    return "";
  } catch (e) {
    const err = e as Error & { cause?: { code?: string; message?: string } };
    return String(err.cause?.code ?? err.cause?.message ?? err.message ?? e).slice(0, 80);
  }
}

/** Every check, in the order they print. */
export async function checks(ctx: DoctorContext): Promise<Check[]> {
  const out: Check[] = [];
  const add = (c: Check) => out.push(c);
  const win = process.platform === "win32";
  const claude = ctx.findAgent("claude");
  const codex = ctx.findAgent("codex");
  const opencode = ctx.findAgent("opencode");
  const node = nodeBin(ctx.home);
  const [nodeV, claudeV, codexV, opencodeV, claudeShell, claudeAuth, codexAuth, chat, github] = await Promise.all([
    node ? versionOf(node) : Promise.resolve(""),
    claude ? versionOf(claude) : Promise.resolve(""),
    codex ? versionOf(codex) : Promise.resolve(""),
    opencode ? versionOf(opencode) : Promise.resolve(""),
    claude ? loginShellPath("claude") : Promise.resolve(undefined),
    claude ? run(claude, ["auth", "status"]) : Promise.resolve(null),
    codex ? run(codex, ["login", "status"]) : Promise.resolve(null),
    reach(ctx.origin),
    reach("https://github.com"),
  ]);

  const runtime = ctx.install.runtime === "node" ? `Node.js ${process.versions.node}` : ctx.install.runtime === "bun" ? `Bun ${process.versions.bun}` : "its own runtime";
  add({ id: "cli", status: "ok", title: "deco-chat CLI", detail: `${ctx.version} (${ctx.install.mode}, ${tilde(ctx.install.file)}, ${runtime})` });

  // Node.js: the CLI runs on it (npm, install.sh), and the plugin's hooks need it for Claude Code and Codex.
  const nodeFix: Pick<Check, "fix" | "fixer"> = win
    ? { fix: "install Node.js 22+ from https://nodejs.org" }
    : { fix: `deco-chat doctor --fix (or: curl -fsSL ${ctx.origin}/install.sh | sh)`, fixer: "node" };
  const hooks = !!(claude || codex);
  if (ctx.install.runtime === "node" && major(process.versions.node) < 18)
    add({ id: "node", status: "fail", title: "Node.js", detail: `${process.versions.node} runs this CLI: deco.chat needs 18 or newer`, ...nodeFix });
  else if (hooks && !node)
    add({ id: "node", status: "fail", title: "Node.js", detail: "not found: the plugin's hooks need it (room questions and permissions stay in the terminal)", ...nodeFix });
  else if (hooks && major(nodeV) < 18)
    add({ id: "node", status: "fail", title: "Node.js", detail: `${nodeV || "unknown version"} at ${tilde(node)}: the plugin's hooks need 18 or newer`, ...nodeFix });
  else if (ctx.install.runtime === "node" && major(process.versions.node) < 22)
    add({ id: "node", status: "warn", title: "Node.js", detail: `${process.versions.node}: before 22 there is no WebSocket, so listen falls back to polling`, fix: "use Node.js 22+ (https://nodejs.org)" });
  else if (ctx.install.runtime === "node" || hooks)
    add({ id: "node", status: "ok", title: "Node.js", detail: hooks ? `${nodeV} at ${tilde(node)}` : `${process.versions.node} (runs this CLI)` });
  else add({ id: "node", status: "skip", title: "Node.js", detail: "not needed: this CLI has its own runtime, and there is no Claude Code or Codex here" });

  // git: Claude Code and Codex download the plugin's marketplace with it; without an agent it is optional (the CLI
  // uses this folder when there is no repo). Never run on a Mac without the developer tools.
  const git = onPath("git");
  const gitFix = process.platform === "darwin" ? "xcode-select --install" : win ? "install Git for Windows (https://git-scm.com)" : "install git with your system's package manager (for example: sudo apt install git)";
  const gitWhy = hooks ? "the deco-chat plugin comes from GitHub through git" : "the CLI uses the current folder as the project";
  if (!git) add({ id: "git", status: hooks ? "fail" : "warn", title: "git", detail: `not found: ${gitWhy}`, fix: gitFix });
  else if (!gitUsable())
    add({ id: "git", status: hooks ? "fail" : "warn", title: "git", detail: `/usr/bin/git needs the Command Line Tools, which are not installed (not run): ${gitWhy}`, fix: gitFix });
  else add({ id: "git", status: "ok", title: "git", detail: `${await versionOf(git)} at ${tilde(git)}` });

  const login = ctx.login;
  if (login.state === "ok")
    add({ id: "login", status: "ok", title: "deco.chat login", detail: `${login.who ?? "logged in"} on ${login.origin ?? ctx.origin}` });
  else
    add({ id: "login", status: "fail", title: "deco.chat login", detail: login.state === "none" ? "not logged in on this computer" : login.state === "refused" ? "the server refused the saved login" : "the saved login expired", fix: "deco-chat login" });

  add(ctx.hubPort
    ? { id: "hub", status: "ok", title: "hub", detail: `running on 127.0.0.1:${ctx.hubPort}` }
    : { id: "hub", status: "skip", title: "hub", detail: "not running: it starts with the first call, listen or watch" });
  add(ctx.hc
    ? { id: "hc", status: "ok", title: "herdr-core (hc)", detail: tilde(ctx.hc) }
    : { id: "hc", status: "warn", title: "herdr-core (hc)", detail: "not found: only `deco-chat watch` needs it (the deco.chat app has its own)", fix: HC_INSTALL });

  // Claude Code: where it is, where a new terminal finds it (the runner opens it there), its login and the plugin.
  if (!claude) {
    if (codex || opencode) add({ id: "claude", status: "skip", title: "Claude Code", detail: `not installed (this computer has ${codex ? "Codex" : "OpenCode"})` });
    else add({ id: "claude", status: "fail", title: "Claude Code", detail: "not installed, and Codex and OpenCode are not either", fix: win ? "irm https://claude.ai/install.ps1 | iex (PowerShell)" : `deco-chat doctor --fix (or: ${CLAUDE_INSTALL})`, ...(win ? {} : { fixer: "claude" as const }) });
  } else {
    const where = `${claudeV || "unknown version"} at ${tilde(claude)}`;
    if (claudeShell === "")
      add({ id: "claude", status: "warn", title: "Claude Code", detail: `${where}, but a new terminal does not find it`, fix: `add ${tilde(join(claude, ".."))} to PATH in your shell's profile` });
    else if (claudeShell && claudeShell !== claude)
      add({ id: "claude", status: "warn", title: "Claude Code", detail: `${where}, but a new terminal runs ${tilde(claudeShell)}`, fix: "keep one Claude Code (claude doctor shows each install)" });
    else add({ id: "claude", status: "ok", title: "Claude Code", detail: where });
    // `claude auth status`: JSON with loggedIn, exit 1 when logged out (Claude Code 2.1).
    const auth = /"loggedIn"\s*:\s*(true|false)/.exec(claudeAuth?.out ?? "")?.[1];
    const method = /"authMethod"\s*:\s*"([\w-]+)"/.exec(claudeAuth?.out ?? "")?.[1];
    if (auth === "true") add({ id: "claude-login", status: "ok", title: "Claude Code login", detail: `logged in${method ? ` (${method})` : ""}` });
    else if (auth === "false") add({ id: "claude-login", status: "fail", title: "Claude Code login", detail: "not logged in", fix: "claude auth login" });
    else add({ id: "claude-login", status: "warn", title: "Claude Code login", detail: "couldn't read `claude auth status`", fix: "update Claude Code (claude update), or log in with: claude auth login" });
    const plugin = ctx.claudePlugin();
    const pluginFix = { fix: "deco-chat doctor --fix (or: claude plugin marketplace add decocms/chat, then claude plugin install deco-chat@deco-chat)", fixer: "claude-plugin" as const };
    if (!plugin) add({ id: "claude-plugin", status: "fail", title: "deco-chat plugin (Claude Code)", detail: "not installed", ...pluginFix });
    else if (olderVersion(plugin, ctx.version))
      add({ id: "claude-plugin", status: "warn", title: "deco-chat plugin (Claude Code)", detail: `${plugin}, older than the CLI (${ctx.version})`, ...pluginFix, fix: "deco-chat doctor --fix (or: claude plugin marketplace update deco-chat, then claude plugin update deco-chat@deco-chat)" });
    else if (olderVersion(ctx.version, plugin))
      add({ id: "claude-plugin", status: "warn", title: "deco-chat plugin (Claude Code)", detail: `${plugin}, newer than the CLI (${ctx.version})`, fix: ctx.install.mode === "app" ? "update the deco.chat app" : ctx.install.mode === "install.sh" ? `curl -fsSL ${ctx.origin}/install.sh | sh` : "npm i -g @decocms/chat@latest" });
    else add({ id: "claude-plugin", status: "ok", title: "deco-chat plugin (Claude Code)", detail: plugin });
  }

  // Codex: optional when another agent is here.
  if (!codex) add({ id: "codex", status: "skip", title: "Codex", detail: "not installed (optional)" });
  else {
    if (olderVersion(codexV, MIN_CODEX))
      add({ id: "codex", status: "fail", title: "Codex", detail: `${codexV || "unknown version"} at ${tilde(codex)}: deco.chat needs ${MIN_CODEX} or newer`, fix: "update Codex (the way you installed it: npm, brew or its installer)" });
    else add({ id: "codex", status: "ok", title: "Codex", detail: `${codexV} at ${tilde(codex)}` });
    // `codex login status`: exit 0 when logged in. Its text can name the account: not printed.
    if (codexAuth?.code === 0) add({ id: "codex-login", status: "ok", title: "Codex login", detail: "logged in" });
    else if (/not logged in/i.test(codexAuth?.out ?? "")) add({ id: "codex-login", status: "fail", title: "Codex login", detail: "not logged in", fix: "codex login" });
    else add({ id: "codex-login", status: "warn", title: "Codex login", detail: "couldn't read `codex login status`", fix: "codex login" });
    if (ctx.codexPlugin()) add({ id: "codex-plugin", status: "ok", title: "deco-chat plugin (Codex)", detail: "installed" });
    else add({ id: "codex-plugin", status: "fail", title: "deco-chat plugin (Codex)", detail: "not installed", fix: "deco-chat doctor --fix (or: codex plugin marketplace add decocms/chat, then codex plugin add deco-chat@deco-chat)", fixer: "codex-plugin" });
  }

  // OpenCode: optional too. It has free models without a login, so its login is not checked.
  if (!opencode) add({ id: "opencode", status: "skip", title: "OpenCode", detail: "not installed (optional)" });
  else {
    const where = `${opencodeV || "unknown version"} at ${tilde(opencode)}`;
    if (olderVersion(opencodeV, MIN_OPENCODE))
      add({ id: "opencode", status: "warn", title: "OpenCode", detail: `${where}: deco.chat was checked with ${MIN_OPENCODE} or newer`, fix: "opencode upgrade" });
    else add({ id: "opencode", status: "ok", title: "OpenCode", detail: where });
    const skill = ctx.opencodeSkill();
    if (skill === "ok") add({ id: "opencode-skill", status: "ok", title: "deco-chat skill (OpenCode)", detail: "installed" });
    else add({ id: "opencode-skill", status: "warn", title: "deco-chat skill (OpenCode)", detail: skill ? "of another version of the CLI" : "not installed", fix: "deco-chat doctor --fix", fixer: "opencode-skill" });
  }

  const host = ctx.origin.replace(/^https?:\/\//, "");
  add(chat ? { id: "net-chat", status: "fail", title: host, detail: `can't reach it (${chat})`, fix: "check the network, VPN or proxy" } : { id: "net-chat", status: "ok", title: host, detail: "reachable" });
  add(github ? { id: "net-github", status: "fail", title: "github.com", detail: `can't reach it (${github}): the plugin and the app download from there`, fix: "check the network, VPN or proxy" } : { id: "net-github", status: "ok", title: "github.com", detail: "reachable" });
  return out;
}

/** `bin args` with its output on stderr, up to 3 minutes. True when it exited 0. */
function agentFix(bin: string, args: string[]): boolean {
  const a = agentCmd(bin, args);
  return spawnSync(a.file, a.args, { stdio: ["ignore", 2, 2], timeout: 180_000, shell: a.shell }).status === 0;
}

/** Runs one fix with its output on stderr (stdout is for the report). True when it exited 0. */
function fix(fixer: Fixer, ctx: DoctorContext): boolean {
  const sh = (line: string) => spawnSync("sh", ["-c", line], { stdio: ["ignore", 2, 2] }).status === 0;
  const say = (s: string) => process.stderr.write(`\n→ ${s}\n`);
  switch (fixer) {
    case "claude":
      say(`installing Claude Code with Anthropic's installer (${CLAUDE_INSTALL}; into ~/.local/bin, no sudo)`);
      return sh(CLAUDE_INSTALL);
    case "node": {
      // The CLI itself on an old Node.js, or install.sh's copy: install.sh again (it moves the CLI to the new Node.js).
      const all = ctx.install.mode === "install.sh" || (ctx.install.runtime === "node" && major(process.versions.node) < 18);
      const line = `curl -fsSL ${ctx.origin}/install.sh | sh${all ? "" : " -s -- --node-only"}`;
      say(`installing Node.js into ${tilde(join(ctx.home, "node"))} (${line}; no sudo)`);
      return sh(line);
    }
    case "claude-plugin": {
      const claude = ctx.findAgent("claude");
      if (!claude) return false;
      if (!gitUsable()) return say("the deco-chat plugin needs git first (see the git line)"), false;
      say("installing the deco-chat plugin in Claude Code");
      const c = (...args: string[]) => agentFix(claude, args);
      c("plugin", "marketplace", "add", "decocms/chat");
      c("plugin", "marketplace", "update", "deco-chat");
      return ctx.claudePlugin() ? c("plugin", "update", "deco-chat@deco-chat") : c("plugin", "install", "deco-chat@deco-chat");
    }
    case "codex-plugin": {
      const codex = ctx.findAgent("codex");
      if (!codex) return false;
      if (!gitUsable()) return say("the deco-chat plugin needs git first (see the git line)"), false;
      say("installing the deco-chat plugin in Codex");
      const c = (...args: string[]) => agentFix(codex, args);
      c("plugin", "marketplace", "add", "decocms/chat");
      return c("plugin", "add", "deco-chat@deco-chat");
    }
    case "opencode-skill":
      say("writing the deco-chat skill in OpenCode's config folder");
      try {
        ensureOpencodeSkill();
        return true;
      } catch (e) {
        return say(String((e as Error).message ?? e).split("\n")[0]), false;
      }
  }
}

const MARK: Record<Status, [string, number]> = { ok: ["✓", 32], warn: ["!", 33], fail: ["✗", 31], skip: ["-", 2] };

/** The report as text: one line per check, and the fix under each one that is not ok. */
export function render(list: Check[], color: boolean): string {
  const paint = (code: number, s: string) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
  const width = Math.max(...list.map((c) => c.title.length));
  const lines = list.flatMap((c) => {
    const [mark, code] = MARK[c.status];
    const line = `${paint(code, mark)} ${c.title.padEnd(width)}  ${c.detail}`;
    return c.fix && (c.status === "fail" || c.status === "warn") ? [line, `  ${" ".repeat(width)}  fix: ${c.fix}`] : [line];
  });
  return `${lines.join("\n")}\n`;
}

/** `deco-chat doctor [--json] [--fix[=<fixer>]]`: with a fixer, only that fix. Exits 1 when a check fails. */
export async function doctor(ctx: DoctorContext, opts: { json: boolean; fix: boolean | string }): Promise<never> {
  let list = await checks(ctx);
  const fixed: { id: string; fixer: Fixer; ok: boolean }[] = [];
  if (opts.fix) {
    // Claude Code first: the plugin and Node.js checks only show once it is there. Each fix runs at most once.
    for (let round = 0; round < 3; round++) {
      const todo = list.filter((c) => c.fixer && (opts.fix === true || opts.fix === c.fixer) && c.status !== "ok" && c.status !== "skip" && !fixed.some((f) => f.fixer === c.fixer));
      if (!todo.length) break;
      const order: Fixer[] = ["claude", "node", "claude-plugin", "codex-plugin", "opencode-skill"];
      const first = order.find((f) => todo.some((c) => c.fixer === f));
      for (const c of todo.filter((c) => (first === "claude" ? c.fixer === "claude" : true)))
        fixed.push({ id: c.id, fixer: c.fixer as Fixer, ok: fix(c.fixer as Fixer, ctx) });
      list = await checks(ctx);
    }
  }
  const failed = list.filter((c) => c.status === "fail");
  if (opts.json) {
    const report = { ok: !failed.length, version: ctx.version, checks: list.map(({ fixer, ...c }) => ({ ...c, fixable: !!fixer })), ...(opts.fix ? { fixed } : {}) };
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    const color = !!process.stdout.isTTY && !process.env.NO_COLOR;
    process.stdout.write(`${opts.fix && fixed.length ? "\n" : ""}deco-chat doctor\n\n${render(list, color)}`);
    const left = list.filter((c) => c.status === "fail" || c.status === "warn");
    if (opts.fix) {
      if (fixed.length) process.stdout.write(`\nFixed: ${fixed.map((f) => `${f.id} ${f.ok ? "ok" : "failed"}`).join(", ")}\n`);
      const yours = left.filter((c) => !c.fixer || fixed.some((f) => f.fixer === c.fixer));
      if (yours.length) process.stdout.write(`\n--fix can't do these for you: ${yours.map((c) => c.title).join(", ")}. Run the fix line under each.\n`);
    } else if (left.some((c) => c.fixer)) process.stdout.write("\nRun `deco-chat doctor --fix` to install what is missing (no sudo).\n");
  }
  process.exit(failed.length ? 1 : 0);
}
