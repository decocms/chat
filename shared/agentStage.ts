// The opening stages of an agent turned on in a room (product owner, Dec 2026), shown on its row in "Seus agents". The
// server owns the desired state of each machine (src/desiredState.ts); the stages say how far the machine got:
//   1. sending:   the switch is saved (room_agents.switched_at): the agent is in its machine's desired list, and the
//                 machine's runner has not reported it yet.
//   2. opening:   the runner reported it has the agent (runner_at) and opens its terminal.
//   3. starting:  the runner opened its terminal (started_at); its Claude has not bound the agent or listened yet.
//   4. listening: the agent's own session waits on the room.
// Each stage has a time limit; past it the row says why: the machine is offline, its CLI is too old to take the desired
// list, the runner did not report the agent, its Claude did not bind the agent (its launch token), or it bound and did
// not start to listen. An agent that a session opened by hand runs (not managed) has no stages: it listens or it idles.

export type AgentStage =
  "off" | "idle" | "sending" | "opening" | "starting" | "listening" | "failed";
export type AgentStageReason = "offline" | "cli" | "runner" | "bind" | "listen";

/** How long each stage may take before it is an error. */
export const STAGE_WAIT = {
  /** Switch saved → the runner reports it. Its hub gets the desired list at once (its socket), else in ≤ 15 s. */
  sending: 45_000,
  /** The runner reported it → it opened the terminal. */
  opening: 60_000,
  /** The terminal opened → its Claude binds the agent and listens. A Claude that resumes a long conversation can take a
   *  while. */
  starting: 120_000,
} as const;

export type StageInput = {
  on: boolean;
  online: boolean;
  listening: boolean;
  /** Its machine's runner opens it. Default true. */
  managed?: boolean;
  /** A live session runs it. */
  bound?: boolean;
  /** Its machine's runner is older than the desired list. */
  cli_old?: boolean;
  switched_at?: number | null;
  runner_at?: number | null;
  started_at?: number | null;
  /** The server's clock when it answered: an age is never less than it says (a client clock behind the server's). */
  server_now?: number;
};

/** The stage of one agent in one room at `now` (the app's clock). */
export function agentStage(
  p: StageInput,
  now: number,
): { stage: AgentStage; reason?: AgentStageReason } {
  if (!p.on) return { stage: "off" };
  if (p.listening) return { stage: "listening" };
  if (p.managed === false) return { stage: "idle" };
  if (!p.online) return { stage: "failed", reason: "offline" };
  if (p.cli_old) return { stage: "failed", reason: "cli" };
  const age = (t: number) => Math.max(now - t, (p.server_now ?? 0) - t);
  const sw = p.switched_at ?? 0;
  // A stage counts only for the switch's latest turn on (the server clears them then, this also covers a stale read).
  const started = p.started_at && p.started_at >= sw ? p.started_at : null;
  const got = p.runner_at && p.runner_at >= sw ? p.runner_at : null;
  if (started)
    return age(started) > STAGE_WAIT.starting
      ? { stage: "failed", reason: p.bound ? "listen" : "bind" }
      : { stage: "starting" };
  if (got)
    return age(got) > STAGE_WAIT.opening
      ? { stage: "failed", reason: "runner" }
      : { stage: "opening" };
  return !sw || age(sw) > STAGE_WAIT.sending
    ? { stage: "failed", reason: "runner" }
    : { stage: "sending" };
}

// The stop of an agent removed in a room (Gimenes, Dec 2026): its row stays in "Seus agents" until its machine's runner
// confirms its process tree gone (src/desiredState.ts killFor; the runner: SIGTERM, then SIGKILL, cli/killTree.ts), then
// it leaves (stopped). Past STOP_WAIT without that the row says the runner did not confirm; when even SIGKILL left a pid
// running, it says so with the runner's reason.
export type StopStage = "stopping" | "failed";
export type StopReason = "offline" | "runner" | "kill";
/** Removed → the runner reports it killed: its grace (5 s) and SIGKILL's (3 s), plus a pass or two (≤ 15 s each). */
export const STOP_WAIT = 45_000;

export type StopInput = {
  online: boolean;
  removed_at: number;
  /** The runner's reason when even SIGKILL did not end it. */
  error?: string | null;
  server_now?: number;
};

/** Where the stop of a removed agent is at `now` (the app's clock). */
export function stopStage(
  p: StopInput,
  now: number,
): { stage: StopStage; reason?: StopReason } {
  if (p.error) return { stage: "failed", reason: "kill" };
  // Offline: it stops when its machine comes back (its runner gets the kill list then).
  if (!p.online) return { stage: "stopping", reason: "offline" };
  const age = Math.max(now - p.removed_at, (p.server_now ?? 0) - p.removed_at);
  return age > STOP_WAIT
    ? { stage: "failed", reason: "runner" }
    : { stage: "stopping" };
}
