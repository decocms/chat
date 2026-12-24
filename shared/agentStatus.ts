// The status of one of your agents in a room, as the "Seus agents" card shows it (Pamela, deco.chat thread 7320b629,
// Dec 2026). The switch (room_agents.on_) is your intent: only you change it (#1589, src/switchSettle.ts). The status is
// one short line next to it. It is muted while the app handles it alone, strong (a red dot) only when it needs you, and
// it has at most one button. The words are in shared/agentStageText.ts.
//
// It reads only what the room's agents answer has (GET /api/books/:id/agents, RoomAgentRow): the stage now
// (shared/agentStage.ts), and for a runner's agent that failed since it last listened, `retries` and `fail_reason`.
// `stopped` is not in that answer: it comes from the room's acks (the app's own reading, web/features/chat/stopped.ts).
// A login screen has no signal yet: no status for it (follow-up).

import { agentStage, RELAUNCH_MAX, type StageInput } from "./agentStage";
import type { AgentStageReason } from "./agentStage";

export type AgentStatusKind =
  /** Its own session waits on the room. */
  | "listening"
  /** Its own session works on a message. */
  | "working"
  /** Its machine's runner opens it (sending, opening, starting). */
  | "starting"
  /** A session opened by hand, switched on: the app waits for it to call. */
  | "waiting"
  /** It dropped (or did not start) and the server opens it again with a growing wait. */
  | "retrying"
  /** Its machine is offline or its hub dropped (a laptop that sleeps): it comes back on its own. */
  | "asleep"
  /** The server opened it again RELAUNCH_MAX times and stopped: only its person starts it again. */
  | "stuck"
  /** Its machine's deco.chat is too old to open it. */
  | "update"
  /** Its machine does not have its client. */
  | "install"
  /** It stopped at something only its own screen can answer, or its program did not start START_FAILS times in a row. */
  | "needs"
  /** Its question waits for its person in the room. */
  | "asked"
  /** A session opened by hand whose terminal closed: only its person opens it again, in a terminal. It has no switch
   *  (owner, msg 7481: "o switch on só funciona para managed"), only edit and remove. */
  | "closed"
  /** Its person turned it off here. */
  | "off";

/** on: it answers (lime). wait: the app handles it (amber dot, muted line). off: nothing to do (grey). bad: it needs you
 *  (red dot, strong line). */
export type AgentStatusTone = "on" | "wait" | "off" | "bad";

/** The one button of a row. retry: turn it off and on again (a new launch, src/seatSwitch.ts). update and install copy
 *  the command its machine needs. */
export type AgentStatusAction = "retry" | "update" | "install";

export type AgentStatus = {
  kind: AgentStatusKind;
  tone: AgentStatusTone;
  action?: AgentStatusAction;
};

const TONE: Record<AgentStatusKind, AgentStatusTone> = {
  listening: "on",
  working: "on",
  starting: "wait",
  waiting: "wait",
  retrying: "wait",
  asleep: "off",
  stuck: "bad",
  update: "bad",
  install: "bad",
  needs: "bad",
  asked: "bad",
  closed: "bad",
  off: "off",
};
const ACTION: Partial<Record<AgentStatusKind, AgentStatusAction>> = {
  stuck: "retry",
  update: "update",
  install: "install",
  needs: "retry",
};
/** After this many failed starts in a row (its terminal opened, its program never took the agent) the line stops saying
 *  "reconectando sozinho…": what stops it is on its screen. The server still tries (RELAUNCH_MAX). */
export const START_FAILS = 3;
const of = (kind: AgentStatusKind): AgentStatus => ({
  kind,
  tone: TONE[kind],
  ...(ACTION[kind] ? { action: ACTION[kind] } : {}),
});

export type AgentStatusInput = StageInput & {
  /** Relaunches since it last listened (RoomAgentRow.retries); sent only while it is on. */
  retries?: number;
  /** Why its last start failed (RoomAgentRow.fail_reason); sent with retries. */
  fail_reason?: AgentStageReason;
  /** It stopped at a question: on its own screen, or in the room. */
  stopped?: "screen" | "room";
};

/** The status of one agent at `now` (the app's clock). Pure (tested in scripts/agent-status.test.ts). */
export function agentStatus(p: AgentStatusInput, now: number): AgentStatus {
  const s = agentStage(p, now);
  // Opened by hand, its session gone: no switch can bring it back (on: it needs you; off: nothing to do here).
  if (
    p.managed === false &&
    !p.bound &&
    (s.stage === "off" || s.stage === "failed")
  )
    return s.stage === "off" ? { kind: "closed", tone: "off" } : of("closed");
  if (s.stage === "off") return of("off");
  const asleep = s.stage === "reconnecting" || s.reason === "offline";
  // Opened by hand: no switch starts its session again, so no "Tentar de novo".
  if (p.stopped && !asleep)
    return p.stopped === "room"
      ? of("asked")
      : p.managed === false
        ? { kind: "needs", tone: "bad" }
        : of("needs");
  if (s.stage === "listening") return of("listening");
  if (s.stage === "working") return of("working");
  if (asleep) return of("asleep");
  if (s.reason === "cli") return of("update");
  // Opened by hand: no runner opens it again. Waiting for its session, or its terminal closed.
  if (p.managed === false)
    return of(s.stage === "waiting" ? "waiting" : "closed");
  const retries = p.retries ?? 0;
  // Its runner reported that its machine does not have the client: it is parked at once (src/desiredState.ts gave_up).
  if (p.fail_reason === "missing" && retries > 0) return of("install");
  if (p.fail_reason === "bind" && retries >= START_FAILS) return of("needs");
  // Past RELAUNCH_MAX the server stops opening it (DESIRED_SQL) until its person, a wake, or a listen.
  if (retries > RELAUNCH_MAX) return of("stuck");
  // A stage that failed here is opened again by the server's next settle; a relaunch waits (switched_at in the future).
  if (s.stage === "failed" || retries > 0) return of("retrying");
  return of("starting");
}

/** It needs its person (the header counts it as "precisa de você"). */
export const needsYou = (s: AgentStatus) => s.tone === "bad";

/** The counts of the header under "Seus agents" ("1 ouvindo · 1 reconectando · 1 precisa de você"), in that order. */
export type AgentStatusCounts = {
  listening: number;
  starting: number;
  retrying: number;
  asleep: number;
  needsYou: number;
  off: number;
};
export function agentStatusCounts(
  all: readonly AgentStatus[],
): AgentStatusCounts {
  const n = (test: (s: AgentStatus) => boolean) => all.filter(test).length;
  return {
    listening: n((s) => s.tone === "on"),
    starting: n((s) => s.kind === "starting" || s.kind === "waiting"),
    retrying: n((s) => s.kind === "retrying"),
    asleep: n((s) => s.kind === "asleep"),
    needsYou: n(needsYou),
    off: n((s) => s.kind === "off"),
  };
}
