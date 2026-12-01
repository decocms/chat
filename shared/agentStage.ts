// The opening stages of an agent turned on in a room (product owner, Dec 2026), shown on its row in "Seus agents":
//   1. sending:   its switch is saved on the server (room_agents.switched_at), its machine's runner has not got it yet.
//   2. opening:   the runner got it (runner_at, its claude_rooms call after the switch's notice) and opens the agent.
//   3. starting:  the runner opened, restarted or woke its process (started_at); that process does not listen yet.
//   4. listening: a process of the agent waits on the room (the personas query's `listening`).
// Each stage has a time limit; past it the row says why: the machine is offline, the runner did not answer, or the
// agent did not start to listen. A runner from before the stages (acks false) reports none of them: the row goes from
// sending to starting (stage 2 is skipped) and only the last limit applies.

export type AgentStage =
  "off" | "sending" | "opening" | "starting" | "listening" | "failed";
export type AgentStageReason = "offline" | "runner" | "listen";

/** How long each stage may take before it is an error. */
export const STAGE_WAIT = {
  /** Switch saved → the runner got it. Its runner hears the switch at once (its socket), else it asks every 15 s. */
  sending: 45_000,
  /** The runner got it → it opened the process. */
  opening: 60_000,
  /** The process opened → it listens. A Claude that resumes a long conversation can take a while. */
  starting: 120_000,
  /** An older runner (no acks): switch saved → it listens. */
  legacy: 180_000,
} as const;

export type StageInput = {
  on: boolean;
  online: boolean;
  listening: boolean;
  acks?: boolean;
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
  if (!p.online) return { stage: "failed", reason: "offline" };
  const age = (t: number) => Math.max(now - t, (p.server_now ?? 0) - t);
  const sw = p.switched_at ?? 0;
  // A stage counts only for the switch's latest turn on (the server clears them then, this also covers a stale read).
  const started = p.started_at && p.started_at >= sw ? p.started_at : null;
  const got = p.runner_at && p.runner_at >= sw ? p.runner_at : null;
  if (started)
    return age(started) > STAGE_WAIT.starting
      ? { stage: "failed", reason: "listen" }
      : { stage: "starting" };
  if (p.acks) {
    if (got)
      return age(got) > STAGE_WAIT.opening
        ? { stage: "failed", reason: "runner" }
        : { stage: "opening" };
    return sw && age(sw) > STAGE_WAIT.sending
      ? { stage: "failed", reason: "runner" }
      : { stage: "sending" };
  }
  // An older runner: nothing between the switch and the listen.
  if (!sw) return { stage: "starting" };
  return age(sw) > STAGE_WAIT.legacy
    ? { stage: "failed", reason: "listen" }
    : age(sw) < 5_000
      ? { stage: "sending" }
      : { stage: "starting" };
}
