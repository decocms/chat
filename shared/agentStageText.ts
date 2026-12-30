// What an agent's row says next to its switch (Pamela, deco.chat thread 7320b629, Dec 2026): one short line for its
// status (shared/agentStatus.ts) and at most one button. No "desligou: …" and no help block under the row: the server
// opens a dropped agent again by itself (src/switchSettle.ts), and only a status that needs its person has a button.
// The line names the machine only when the row does (a phone, or a person with more than one computer).
import type { AgentKind } from "./agentKinds";
import type {
  AgentStatusAction,
  AgentStatusCounts,
  AgentStatusKind,
} from "./agentStatus";

export type AgentStageLang = "pt" | "en";
export type AgentStatusVars = {
  /** The client's name (KIND_NAME: "Claude Code"). */
  agent: string;
  /** The machine's name, only when the row names it. */
  machine?: string;
};

const LINE: Record<AgentStageLang, Record<AgentStatusKind, string>> = {
  pt: {
    listening: "ouvindo",
    working: "trabalhando",
    starting: "abrindo o {agent}…",
    waiting: "esperando a sessão do {agent}…",
    retrying: "reconectando sozinho…",
    asleep: "computador dormindo · volta sozinho",
    stuck: "não conseguiu reconectar",
    update: "deco.chat desatualizado",
    install: "{agent} não instalado",
    needs: "precisa de você na tela dele",
    asked: "fez uma pergunta pra você na sala",
    closed: "sessão fechada · reabra no terminal",
    off: "desativado",
  },
  en: {
    listening: "listening",
    working: "working",
    starting: "opening {agent}…",
    waiting: "waiting for the {agent} session…",
    retrying: "reconnecting on its own…",
    asleep: "computer asleep · comes back on its own",
    stuck: "couldn't reconnect",
    update: "deco.chat out of date",
    install: "{agent} not installed",
    needs: "needs you on its screen",
    asked: "asked you a question in the room",
    closed: "session closed · reopen it in its terminal",
    off: "disabled",
  },
};
/** The status in one word, beside the agent's name in "Seus agents" (Gimenes, thread 0d4fa0f9 msgs 11569, 11579). What
 *  a status needs from its person is the line under it (LINE). */
const WORD: Record<AgentStageLang, Record<AgentStatusKind, string>> = {
  pt: {
    listening: "ouvindo",
    working: "trabalhando",
    starting: "abrindo",
    waiting: "esperando",
    retrying: "reconectando",
    asleep: "offline",
    stuck: "parado",
    update: "parado",
    install: "parado",
    needs: "esperando",
    asked: "esperando",
    closed: "fechado",
    off: "desativado",
  },
  en: {
    listening: "listening",
    working: "working",
    starting: "opening",
    waiting: "waiting",
    retrying: "reconnecting",
    asleep: "offline",
    stuck: "stopped",
    update: "stopped",
    install: "stopped",
    needs: "waiting",
    asked: "waiting",
    closed: "closed",
    off: "disabled",
  },
};
export const agentStatusWord = (lang: AgentStageLang, kind: AgentStatusKind) =>
  WORD[lang][kind];
/** The lines that name the machine when the row names machines. */
const ON_MACHINE: Partial<
  Record<AgentStageLang, Partial<Record<AgentStatusKind, string>>>
> = {
  pt: {
    asleep: "{machine} dormindo · volta sozinho",
    update: "deco.chat desatualizado em {machine}",
    install: "{agent} não instalado em {machine}",
    needs: "precisa de você na tela dele, em {machine}",
  },
  en: {
    asleep: "{machine} asleep · comes back on its own",
    update: "deco.chat out of date on {machine}",
    install: "{agent} not installed on {machine}",
    needs: "needs you on its screen, on {machine}",
  },
};

const BUTTON: Record<AgentStageLang, Record<AgentStatusAction, string>> = {
  pt: { retry: "Tentar de novo", update: "Atualizar", install: "Instalar" },
  en: { retry: "Try again", update: "Update", install: "Install" },
};
/** The tooltip of a button that copies a command. */
const COPIES: Record<AgentStageLang, string> = {
  pt: "Copia o comando: {command}",
  en: "Copies the command: {command}",
};

const fill = (text: string, vars: Record<string, string | undefined>) =>
  text.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? "");

/** The line of a status. With `machine`, a status about the machine names it. */
export function agentStatusText(
  lang: AgentStageLang,
  kind: AgentStatusKind,
  vars: AgentStatusVars,
): string {
  const named = vars.machine ? ON_MACHINE[lang]?.[kind] : undefined;
  return fill(named ?? LINE[lang][kind], { ...vars });
}

/** The button of a status's action. */
export const agentStatusButton = (
  lang: AgentStageLang,
  action: AgentStatusAction,
) => BUTTON[lang][action];

/** "Copia o comando: …" for a button that copies `command`. */
export const agentStatusCopies = (lang: AgentStageLang, command: string) =>
  fill(COPIES[lang], { command });

/** How to install Claude Code on each platform. Windows: its installer needs Git for Windows. */
const CLAUDE_INSTALL = {
  unix: "curl -fsSL https://claude.ai/install.sh | bash",
  win32: "irm https://claude.ai/install.ps1 | iex",
};
/** The npm package of each client that installs with npm. */
const NPM: Partial<Record<AgentKind, string>> = {
  codex: "npm i -g @openai/codex",
};

/** The command that "Atualizar" and "Instalar" copy: the deco.chat CLI, or the client for its machine's platform
 *  (fail_detail of a `missing` report: `win32`, `darwin`, `linux`). */
export function agentStatusCommand(
  action: "update" | "install",
  kind: AgentKind,
  platform?: string | null,
): string {
  if (action === "update") return "npm i -g @decocms/chat@latest";
  if (kind !== "claude") return NPM[kind] ?? "";
  return platform === "win32" ? CLAUDE_INSTALL.win32 : CLAUDE_INSTALL.unix;
}

/** The header under "Seus agents": "1 precisa de você · 1 ouvindo · 1 reconectando". "desligados nesta sala" only when
 *  its person turned them all off. Null when there is no agent to count. */
export function agentStatusSummary(
  lang: AgentStageLang,
  c: AgentStatusCounts,
): string | null {
  const total = c.listening + c.starting + c.retrying + c.asleep + c.needsYou;
  if (!total)
    return c.off
      ? lang === "pt"
        ? "desligados nesta sala"
        : "off in this room"
      : null;
  const pt = lang === "pt";
  // What needs the person first: the sidebar cuts a long line at its end (thread 7320b629's order did not fit).
  return [
    c.needsYou
      ? pt
        ? `${c.needsYou} ${c.needsYou === 1 ? "precisa" : "precisam"} de você`
        : `${c.needsYou} ${c.needsYou === 1 ? "needs" : "need"} you`
      : "",
    c.listening ? `${c.listening} ${pt ? "ouvindo" : "listening"}` : "",
    c.starting ? `${c.starting} ${pt ? "abrindo" : "opening"}` : "",
    c.retrying ? `${c.retrying} ${pt ? "reconectando" : "reconnecting"}` : "",
    c.asleep ? `${c.asleep} ${pt ? "dormindo" : "asleep"}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
