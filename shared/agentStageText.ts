// What an agent's row says when its switch went off with a reason (shared/agentStage.ts AgentStageReason), and what its
// person does to fix it (Cecilia, room f94aedb83899, Dec 2026: every error tells the user what to do). The app shows the
// message on the row ("desligou: {message}") and the fix under it, in full.
import type { AgentKind } from "./agentKinds";
import type { AgentStageReason } from "./agentStage";

export type AgentStageLang = "pt" | "en";
export type AgentStageVars = {
  /** The machine's name as the row shows it. */
  machine: string;
  /** The client's name (KIND_NAME: "Claude Code"). */
  agent: string;
  kind: AgentKind;
  /** Its machine's runner opens it; false for a session opened by hand. */
  managed: boolean;
  /** What its terminal showed when its runner gave up opening it (off_detail), when it did. With the reason `missing`:
   *  its machine's platform (`win32`, `darwin`, `linux`), for the install command. */
  detail?: string;
};
export type AgentStageText = { message: string; fix: string };

const MESSAGE: Record<AgentStageLang, Record<AgentStageReason, string>> = {
  pt: {
    offline: "máquina offline",
    cli: "o deco.chat da {machine} está desatualizado",
    runner: "o runner não respondeu",
    bind: "o {agent} abriu, mas não assumiu este agent",
    listen: "o {agent} não começou a ouvir",
    ended: "caiu: o {agent} parou de ouvir",
    session: "sem sessão do {agent}",
    missing: "o {agent} não está instalado em {machine}",
  },
  en: {
    offline: "machine offline",
    cli: "deco.chat on {machine} is out of date",
    runner: "the runner did not answer",
    bind: "{agent} opened but did not take this agent",
    listen: "{agent} did not start listening",
    ended: "dropped: {agent} stopped listening",
    session: "no {agent} session",
    missing: "{agent} is not installed on {machine}",
  },
};

/** The fix of an agent that its machine's runner opens. "session" never happens to one (agentStage). */
const FIX: Record<AgentStageLang, Record<AgentStageReason, string>> = {
  pt: {
    offline:
      "Abra o app deco.chat em {machine} (ou rode deco-chat watch) e ligue de novo.",
    cli: "Atualize o app deco.chat em {machine} (ou rode npm i -g @decocms/chat@latest) e ligue de novo.",
    runner:
      "Reinicie o app deco.chat (ou o deco-chat watch) em {machine} e ligue de novo.",
    bind: "Ligue de novo. Se falhar, abra o {agent} em {machine} e veja se ele pede login ou confirmação.",
    listen:
      "Ligue de novo. Se falhar, abra o {agent} na pasta da sala e {listen}.",
    ended: "Ligue de novo: o app abre o {agent} outra vez.",
    session: "Abra o {agent} na pasta da sala e {listen}.",
    missing: "Instale o {agent} em {machine} e ligue de novo.",
  },
  en: {
    offline:
      "Open the deco.chat app on {machine} (or run deco-chat watch) and turn it on again.",
    cli: "Update the deco.chat app on {machine} (or run npm i -g @decocms/chat@latest) and turn it on again.",
    runner:
      "Restart the deco.chat app (or deco-chat watch) on {machine} and turn it on again.",
    bind: "Turn it on again. If it fails, open {agent} on {machine} and check whether it asks for a login or a confirmation.",
    listen:
      "Turn it on again. If it fails, open {agent} in the room's folder and {listen}.",
    ended: "Turn it on again: the app opens {agent} again.",
    session: "Open {agent} in the room's folder and {listen}.",
    missing: "Install {agent} on {machine} and turn it on again.",
  },
};

/** How to install a client, for the reason `missing`: the command for its machine's platform (off_detail), or for each
 *  platform when it is not known. Windows: Claude Code's installer needs Git for Windows, and it often leaves
 *  %USERPROFILE%\.local\bin out of PATH (the runner finds it there anyway from CLI 1.10.172). */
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

/** After the fix, when the runner gave up opening it: what its client waited at (its screen's last lines). */
const SHOWED: Record<AgentStageLang, string> = {
  pt: 'O terminal mostrava: "{detail}".',
  en: 'The terminal showed: "{detail}".',
};

/** How a person makes a client listen: the plugin's command in Claude Code, plain words for the others. */
const LISTEN: Record<AgentStageLang, { claude: string; other: string }> = {
  pt: {
    claude: "rode /deco-chat:listen",
    other: "peça para ele ouvir esta sala",
  },
  en: {
    claude: "run /deco-chat:listen",
    other: "ask it to listen to this room",
  },
};

/** The text with its placeholders: {machine}, {agent} and {listen}. */
const fill = (lang: AgentStageLang, text: string, vars: AgentStageVars) => {
  const words: Record<string, string> = {
    machine: vars.machine,
    agent: vars.agent,
    detail: vars.detail ?? "",
    listen: LISTEN[lang][vars.kind === "claude" ? "claude" : "other"],
  };
  return text.replace(/\{(\w+)\}/g, (_, k: string) => words[k] ?? "");
};

/** The fix of a session opened by hand that is not running: only its person's terminal brings it back. */
export function agentHandFix(
  lang: AgentStageLang,
  vars: AgentStageVars,
): string {
  return fill(lang, FIX[lang].session, vars);
}

/** The message and the fix of one reason. A session opened by hand always gets the hand fix: no runner opens it. */
export function agentStageText(
  lang: AgentStageLang,
  reason: AgentStageReason,
  vars: AgentStageVars,
): AgentStageText {
  if (reason === "missing")
    return {
      message: fill(lang, MESSAGE[lang].missing, vars),
      fix: [
        fill(lang, FIX[lang].missing, vars),
        agentInstallHint(lang, vars.kind, vars.detail),
      ]
        .filter(Boolean)
        .join(" "),
    };
  return {
    message: fill(lang, MESSAGE[lang][reason], vars),
    fix: vars.managed
      ? fill(lang, FIX[lang][reason], vars) +
        (vars.detail ? ` ${fill(lang, SHOWED[lang], vars)}` : "")
      : agentHandFix(lang, vars),
  };
}
