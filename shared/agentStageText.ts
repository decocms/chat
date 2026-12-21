// What an agent's row says next to its switch (Pamela, deco.chat thread 7320b629, Dec 2026): one short line for its
// status (shared/agentStatus.ts), and at most one button. No "desligou: …" and no help block: the app retries by
// itself, and only a status that needs its person has a button. The web, desktop, iOS and Android show these words.
import type { AgentKind } from "./agentKinds";
import type { AgentStatusAction, AgentStatusKind } from "./agentStatus";

export type AgentStageLang = "pt" | "en";
export type AgentStatusVars = {
  /** The client's name (KIND_NAME: "Claude Code"). */
  agent: string;
  /** The machine's name, only when the row names it (a phone, or a person with more than one computer). */
  machine?: string;
};

const LINE: Record<AgentStageLang, Record<AgentStatusKind, string>> = {
  pt: {
    listening: "ouvindo",
    working: "trabalhando",
    starting: "abrindo o {agent}…",
    retrying: "reconectando sozinho…",
    asleep: "computador dormindo · volta sozinho",
    login: "o {agent} pede login",
    ask: "o {agent} espera sua resposta",
    stuck: "não conseguiu reconectar",
    update: "o deco.chat do computador está desatualizado",
    install: "o {agent} não está instalado",
    closed: "o {agent} fechou · abra de novo",
    off: "desligado",
  },
  en: {
    listening: "listening",
    working: "working",
    starting: "opening {agent}…",
    retrying: "reconnecting on its own…",
    asleep: "computer asleep · comes back on its own",
    login: "{agent} needs a login",
    ask: "{agent} is waiting for you",
    stuck: "couldn't reconnect",
    update: "deco.chat on the computer is out of date",
    install: "{agent} is not installed",
    closed: "{agent} closed · open it again",
    off: "off",
  },
};
/** The statuses whose action is on the computer: the line names it when the row names machines. */
const ON_MACHINE: ReadonlySet<AgentStatusKind> = new Set([
  "login",
  "ask",
  "update",
  "install",
]);
const ON: Record<AgentStageLang, string> = {
  pt: " no {machine}",
  en: " on {machine}",
};

const BUTTON: Record<AgentStageLang, Record<AgentStatusAction, string>> = {
  pt: {
    login: "Fazer login",
    open: "Abrir o {agent}",
    retry: "Tentar de novo",
    update: "Atualizar",
    install: "Instalar",
  },
  en: {
    login: "Log in",
    open: "Open {agent}",
    retry: "Try again",
    update: "Update",
    install: "Install",
  },
};

const fill = (text: string, vars: AgentStatusVars) =>
  text.replace(/\{(\w+)\}/g, (_, k: string) =>
    k === "agent" ? vars.agent : k === "machine" ? (vars.machine ?? "") : "",
  );

/** The line of a status. With `machine`, a status whose action is on the computer says which one. */
export function agentStatusText(
  lang: AgentStageLang,
  kind: AgentStatusKind,
  vars: AgentStatusVars,
): string {
  return fill(
    LINE[lang][kind] + (vars.machine && ON_MACHINE.has(kind) ? ON[lang] : ""),
    vars,
  );
}

/** The button of a status's action. */
export function agentStatusButton(
  lang: AgentStageLang,
  action: AgentStatusAction,
  vars: AgentStatusVars,
): string {
  return fill(BUTTON[lang][action], vars);
}

/** The command that "Atualizar" and "Instalar" copy: the deco.chat CLI, or the client for its machine's platform
 *  (status_detail of a `missing` report: `win32`, `darwin`, `linux`). */
export function agentStatusCommand(
  action: "update" | "install",
  kind: AgentKind,
  platform?: string,
): string {
  if (action === "update") return "npm i -g @decocms/chat@latest";
  if (kind !== "claude") return NPM[kind] ?? "";
  return platform === "win32" ? CLAUDE_INSTALL.win32 : CLAUDE_INSTALL.unix;
}

/** How to install a client, for the reason `missing`: the command for its machine's platform (off_detail), or for each
 *  platform when it is not known. Windows: Claude Code's installer needs Git for Windows, and it often leaves
 *  %USERPROFILE%\.local\bin out of PATH (the runner finds it there anyway from CLI 1.10.180). */
const CLAUDE_INSTALL = {
  unix: "curl -fsSL https://claude.ai/install.sh | bash",
  win32: "irm https://claude.ai/install.ps1 | iex",
};
const INSTALL: Record<
  AgentStageLang,
  { unix: string; win32: string; any: string; npm: string }
> = {
  pt: {
    unix: `No terminal: ${CLAUDE_INSTALL.unix}`,
    win32: `No PowerShell: ${CLAUDE_INSTALL.win32} (precisa do Git for Windows). Se o instalador disser que a pasta .local\\bin não está no PATH, adicione %USERPROFILE%\\.local\\bin ao PATH.`,
    any: `No macOS ou Linux: ${CLAUDE_INSTALL.unix}. No Windows (PowerShell): ${CLAUDE_INSTALL.win32} (precisa do Git for Windows).`,
    npm: "No terminal: {npm}",
  },
  en: {
    unix: `In a terminal: ${CLAUDE_INSTALL.unix}`,
    win32: `In PowerShell: ${CLAUDE_INSTALL.win32} (it needs Git for Windows). If the installer says .local\\bin is not in your PATH, add %USERPROFILE%\\.local\\bin to PATH.`,
    any: `On macOS or Linux: ${CLAUDE_INSTALL.unix}. On Windows (PowerShell): ${CLAUDE_INSTALL.win32} (it needs Git for Windows).`,
    npm: "In a terminal: {npm}",
  },
};
/** The npm package of each client that installs with npm. */
const NPM: Partial<Record<AgentKind, string>> = {
  codex: "npm i -g @openai/codex",
};

/** How to install the client of this kind on a machine of this platform (process.platform, or undefined). */
export function agentInstallHint(
  lang: AgentStageLang,
  kind: AgentKind,
  platform?: string,
): string {
  const t = INSTALL[lang];
  if (kind !== "claude") {
    const npm = NPM[kind];
    return npm ? t.npm.replace("{npm}", npm) : "";
  }
  if (platform === "win32") return t.win32;
  if (platform === "darwin" || platform === "linux") return t.unix;
  return t.any;
}
