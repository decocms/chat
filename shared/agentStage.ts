// The stages of an agent turned on in a room (product owner, Dec 2026), shown on its row in "Seus agents". The
// server owns the desired state of each machine (src/desiredState.ts); the stages say how far the machine got:
//   1. sending:   the switch is saved (room_agents.switched_at): the agent is in its machine's desired list, and the
//                 machine's runner has not reported it yet.
//   2. opening:   the runner reported it has the agent (runner_at) and opens its terminal.
//   3. starting:  the runner opened its terminal (started_at); its Claude has not bound the agent or listened yet.
//   4. listening: the agent's own session waits on the room.
// Each stage has a time limit; past it the row says why: the machine is offline, its CLI is too old to take the desired
// list, the runner did not report the agent, its Claude did not bind the agent (its launch token), or it bound and did
// not start to listen.
//
// The switch means "I want it to listen", and only its person turns it off (Gui, Dec 2026, deco.chat thread 377b385d: a
// crash, a Mac that sleeps, an app or runner restart never turn it off). The row shows one of these while it is on:
//   - listening, or working: its own live session called in the last LISTEN_FRESH (it works on a message and is not in
//     a wait now);
//   - sending, opening, starting (an agent that a runner opens), or waiting (a session opened by hand: the app waits for
//     that session to call), each until its time limit;
//   - reconnecting: its machine's hub dropped (a laptop that sleeps), until STAGE_WAIT.reconnecting.
// Any other case is "failed": the switch stays on with the reason. The server opens a runner's agent again, with a
// growing wait (relaunchDelay, src/switchSettle.ts settleSwitches); a session opened by hand comes back when it calls.

export type AgentStage =
  | "off"
  | "sending"
  | "opening"
  | "starting"
  | "waiting"
  | "reconnecting"
  | "working"
  | "listening"
  | "failed";
/** Why an agent that was on did not listen (or stopped): its switch went off with this reason.
 *  offline: its machine is offline. cli: its runner is too old. runner: the runner did not report it. bind: its Claude
 *  did not take its agent. listen: it took it and did not start to listen. ended: its session listened (or ran) after
 *  the switch and then stopped (its Claude exited or went quiet). session: an agent opened by hand with no session.
 *  missing: its machine does not have the agent's client (its runner reports it, src/desiredState.ts `gave_up`; never a
 *  stage that agentStage computes). */
export type AgentStageReason =
  | "offline"
  | "cli"
  | "runner"
  | "bind"
  | "listen"
  | "ended"
  | "session"
  | "missing";
export const AGENT_STAGE_REASONS = [
  "offline",
  "cli",
  "runner",
  "bind",
  "listen",
  "ended",
  "session",
  "missing",
] as const satisfies readonly AgentStageReason[];

/** How long each stage may take before it is an error. */
export const STAGE_WAIT = {
  /** Switch saved → the runner reports it. Its hub gets the desired list at once (its socket), else in ≤ 15 s. */
  sending: 45_000,
  /** The runner reported it → it opened the terminal. */
  opening: 60_000,
  /** The terminal opened → its Claude binds the agent and listens. A Claude that resumes a long conversation can take a
   *  while. While its terminal waits at a menu whose question is in the room, the runner reports it `asking` and each
   *  report starts this again (src/desiredState.ts), for at most ASK_HOLD (cli/deco-chat.ts). */
  starting: 120_000,
  /** A session opened by hand, switched on with no live session: the time it has to call (a Claude that is open and
   *  waits for its switch listens at once; else its person opens it again). */
  waiting: 120_000,
  /** Its machine's hub dropped (the socket closed, or no pong): the time it has to come back. Same as MACHINE_FRESH. */
  reconnecting: 7 * 60_000,
} as const;

/** A runner's new Codex (no `codex resume`) whose process runs and that has no listener yet: the runner reports it
 *  `booting` while it looks for its thread, and each report starts "starting" again (src/desiredState.ts), for at most
 *  this long from the switch. A Codex that took longer than STAGE_WAIT.starting to write its first rollout lost its
 *  switch (Dec 2026). */
export const BOOT_HOLD = 10 * 60_000;

export type StageInput = {
  on: boolean;
  online: boolean;
  listening: boolean;
  /** Its own live session called in the last LISTEN_FRESH (it works and is not in a wait now). */
  working?: boolean;
  /** Its machine's runner opens it. Default true. */
  managed?: boolean;
  /** A live session runs it. */
  bound?: boolean;
  /** Its machine's runner is older than the desired list. */
  cli_old?: boolean;
  /** A session bound it after the switch (it ran in this turn on). */
  ran?: boolean;
  /** Its session ended (its Claude exited, went quiet, or moved to another agent); never set for one that never ran. */
  ended?: boolean;
  /** Since when its machine's hub is down (the socket closed, or it stopped answering pings), when it is. */
  down_at?: number | null;
  switched_at?: number | null;
  runner_at?: number | null;
  started_at?: number | null;
  /** The server's clock when it answered: an age is never less than it says (a client clock behind the server's). */
  server_now?: number;
};

/** The stage of one agent in one room at `now` (the app's clock, or the server's). */
export function agentStage(
  p: StageInput,
  now: number,
): { stage: AgentStage; reason?: AgentStageReason } {
  if (!p.on) return { stage: "off" };
  if (p.listening) return { stage: "listening" };
  if (p.working) return { stage: "working" };
  const age = (t: number) => Math.max(now - t, (p.server_now ?? 0) - t);
  if (p.down_at && age(p.down_at) <= STAGE_WAIT.reconnecting)
    return { stage: "reconnecting" };
  // Its session stopped: it fell (caiu). For a runner's agent only a session of this turn on counts (an older one that
  // exits after a new launch does not fail it); a session opened by hand has no launch, any of its sessions counts.
  if (p.ended && (p.ran || p.managed === false))
    return { stage: "failed", reason: "ended" };
  const sw = p.switched_at ?? 0;
  if (p.managed === false)
    return sw && age(sw) <= STAGE_WAIT.waiting
      ? { stage: "waiting" }
      : { stage: "failed", reason: p.ran ? "ended" : "session" };
  if (!p.online) return { stage: "failed", reason: "offline" };
  if (p.cli_old) return { stage: "failed", reason: "cli" };
  // A stage counts only for the switch's latest turn on (the server clears them then, this also covers a stale read).
  const started = p.started_at && p.started_at >= sw ? p.started_at : null;
  const got = p.runner_at && p.runner_at >= sw ? p.runner_at : null;
  if (started)
    return age(started) > STAGE_WAIT.starting
      ? {
          stage: "failed",
          reason: p.bound ? "listen" : p.ran ? "ended" : "bind",
        }
      : { stage: "starting" };
  if (got)
    return age(got) > STAGE_WAIT.opening
      ? { stage: "failed", reason: "runner" }
      : { stage: "opening" };
  return !sw || age(sw) > STAGE_WAIT.sending
    ? { stage: "failed", reason: "runner" }
    : { stage: "sending" };
}

/** The stages that wait for the agent (each has a time limit). */
export const STAGE_PENDING: readonly AgentStage[] = [
  "sending",
  "opening",
  "starting",
  "waiting",
  "reconnecting",
];

/** The switch as the app shows it: on until its person turns it off, also when its agent failed. */
export const switchShown = (s: { stage: AgentStage }) => s.stage !== "off";

/** How many times in a row the server opens a runner's agent that failed again (src/switchSettle.ts). Past it the
 *  switch stays on and nothing opens it until its person turns it on again, its machine comes back from sleep, or it
 *  listens. */
export const RELAUNCH_MAX = 8;
/** The wait before the n-th relaunch in a row (n from 0): at once, then 1, 2, 4, 8, 16, 30, 30 minutes. Worst case, a
 *  Claude that crashes at each start: 8 launches in about 91 minutes, then none until a person or a wake. */
export const relaunchDelay = (n: number) =>
  n <= 0 ? 0 : Math.min(60_000 * 2 ** (n - 1), 30 * 60_000);
/** relaunchDelay in SQL, of the column `col` (the relaunches so far). */
export const relaunchDelaySql = (col: string) =>
  `CASE ${Array.from({ length: RELAUNCH_MAX }, (_, n) => `WHEN coalesce(${col}, 0) <= ${n} THEN ${relaunchDelay(n)}`).join(" ")} ELSE ${relaunchDelay(RELAUNCH_MAX)} END`;
