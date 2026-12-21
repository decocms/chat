// The status of an agent in a room, as every client shows it (Pamela, deco.chat thread 7320b629, Dec 2026). The switch
// (room_agents.on_) is the person's intent: only the person changes it. The status is one short line next to it, from the
// agent's stage (shared/agentStage.ts) and what the server knows about its failures (room_agents.status_reason,
// status_detail, attempts; src/switchSettle.ts). It is muted while the app handles it alone, strong only when it needs
// the person, with at most one action.
//
// The web computes it with its own clock. The server sends it in each row of GET /api/books/:id/agents (`status`) for
// the native clients (desktop, iOS, Android), which show the same kinds with the same words.

import type { AgentStage, AgentStageReason } from "./agentStage";

export type AgentStatusKind =
  | "listening"
  | "working"
  | "starting"
  | "retrying"
  | "asleep"
  | "login"
  | "ask"
  | "stuck"
  | "update"
  | "install"
  | "closed"
  | "off";
export const AGENT_STATUS_KINDS = [
  "listening",
  "working",
  "starting",
  "retrying",
  "asleep",
  "login",
  "ask",
  "stuck",
  "update",
  "install",
  "closed",
  "off",
] as const satisfies readonly AgentStatusKind[];

/** The one action of a row: login and open bring the agent's terminal to the front on its machine (POST
 *  /api/books/:id/focus), retry relaunches it (POST /api/books/:id/room-agents/:aid/retry), update and install copy the
 *  command. */
export type AgentStatusAction =
  "login" | "open" | "retry" | "update" | "install";
export const AGENT_STATUS_ACTIONS = [
  "login",
  "open",
  "retry",
  "update",
  "install",
] as const satisfies readonly AgentStatusAction[];

/** on: it listens (green). warn: the app handles it (amber). off: nothing to do (grey). bad: it needs its person (red). */
export type AgentStatusTone = "on" | "warn" | "off" | "bad";
export const AGENT_STATUS_TONES = [
  "on",
  "warn",
  "off",
  "bad",
] as const satisfies readonly AgentStatusTone[];

export type AgentStatus = {
  kind: AgentStatusKind;
  tone: AgentStatusTone;
  action?: AgentStatusAction;
  /** It waits for its person (the header counts it as "precisa de você"). */
  needs_you: boolean;
};

/** After this many automatic relaunches that did not listen, the row says "não conseguiu reconectar" with "Tentar de
 *  novo". The server keeps relaunching it (RETRY_BACKOFF). */
export const RETRY_STUCK = 3;
/** The wait before each automatic relaunch, by the number of relaunches before it; the last one repeats. */
export const RETRY_BACKOFF = [
  30_000,
  2 * 60_000,
  10 * 60_000,
  30 * 60_000,
] as const;
/** The wait before the next automatic relaunch after `attempts` relaunches. */
export const retryWait = (attempts: number) =>
  RETRY_BACKOFF[Math.min(Math.max(attempts, 0), RETRY_BACKOFF.length - 1)];

/** What a terminal that did not start showed (status_detail, its last lines): a login screen, a question that waits for
 *  an answer (a trust prompt, a menu), or something else. Pure (tested). */
export function screenAsks(
  detail: string | null | undefined,
): "login" | "ask" | null {
  if (!detail) return null;
  if (/\b(log ?in|sign ?in|\/login|authenticat|oauth|api key)\b/i.test(detail))
    return "login";
  if (
    /(\?\s*$|\?\s|\(y\/n\)|\[y\/n\]|do you trust|trust this folder|yes, proceed|press enter|enter to confirm|❯\s*1\.|›\s*1\.)/im.test(
      detail,
    )
  )
    return "ask";
  return null;
}

export type AgentStatusInput = {
  on: boolean;
  /** Its machine's runner opens it. */
  managed: boolean;
  /** Why it did not listen the last time the server looked (room_agents.status_reason). */
  status_reason?: AgentStageReason | null;
  /** What its terminal showed when its runner gave up opening it (room_agents.status_detail). */
  status_detail?: string | null;
  /** Automatic relaunches since it last listened (room_agents.attempts). */
  attempts?: number | null;
};

const S = (
  kind: AgentStatusKind,
  tone: AgentStatusTone,
  action?: AgentStatusAction,
): AgentStatus => ({
  kind,
  tone,
  ...(action ? { action } : {}),
  needs_you: tone === "bad",
});

/** The status of one agent: its stage now (agentStage) and what the server knows. Pure (tested). */
export function agentStatus(
  s: { stage: AgentStage; reason?: AgentStageReason },
  p: AgentStatusInput,
): AgentStatus {
  if (!p.on || s.stage === "off") return S("off", "off");
  if (s.stage === "listening") return S("listening", "on");
  if (s.stage === "working") return S("working", "on");
  const attempts = p.attempts ?? 0;
  // A runner's `missing` report holds over the stage's own reason (its terminal never opened).
  const reason =
    p.status_reason === "missing"
      ? "missing"
      : s.stage === "failed"
        ? (s.reason ?? p.status_reason ?? "runner")
        : p.status_reason;
  // Its machine sleeps (its hub dropped, or it is offline): it comes back on its own.
  if (
    s.stage === "reconnecting" ||
    (s.stage === "failed" && s.reason === "offline")
  )
    return S("asleep", "off");
  if (reason === "missing") return S("install", "bad", "install");
  if (s.stage === "failed" && reason === "cli")
    return S("update", "bad", "update");
  // A session opened by hand: no runner opens it again, its person does.
  if (!p.managed && s.stage === "failed") return S("closed", "bad");
  const asks = screenAsks(p.status_detail);
  if (asks === "login") return S("login", "bad", "login");
  if (asks === "ask") return S("ask", "bad", "open");
  if (attempts >= RETRY_STUCK) return S("stuck", "bad", "retry");
  if (s.stage === "failed" || attempts > 0 || p.status_reason)
    return S("retrying", "warn");
  return S("starting", "warn");
}

/** The summary under "Seus agents": how many listen, how many connect, how many need you. Pure (tested). */
export function agentStatusSummary(
  lang: "pt" | "en",
  all: AgentStatus[],
): string {
  if (!all.length || all.every((a) => a.kind === "off"))
    return lang === "pt" ? "desligados nesta sala" : "off in this room";
  const on = all.filter((a) => a.tone === "on").length;
  const busy = all.filter((a) => a.tone === "warn").length;
  const need = all.filter((a) => a.needs_you).length;
  const parts = [
    on ? (lang === "pt" ? `${on} ouvindo` : `${on} listening`) : "",
    busy ? (lang === "pt" ? `${busy} conectando` : `${busy} connecting`) : "",
    need
      ? lang === "pt"
        ? `${need} precisa de você`
        : `${need} need${need === 1 ? "s" : ""} you`
      : "",
  ].filter(Boolean);
  return parts.length
    ? parts.join(" · ")
    : lang === "pt"
      ? "ligados · esperando o computador"
      : "on · waiting for the computer";
}
