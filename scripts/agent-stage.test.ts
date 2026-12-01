// The opening stages of an agent in a room (shared/agentStage.ts, owner Dec 2026): sent → the runner acked → its
// Claude started → listening, each with a time limit and the reason when it fails.
import { expect, test } from "bun:test";
import { STAGE_WAIT, STOP_WAIT, agentStage, stopStage, type StageInput } from "../shared/agentStage";

const T = 1_800_000_000_000;
const base: StageInput = { on: true, online: true, listening: false, managed: true, switched_at: T };

test("sending, then opening on its machine, then starting, then listening", () => {
  expect(agentStage(base, T + 1_000)).toEqual({ stage: "sending" });
  expect(agentStage({ ...base, runner_at: T + 2_000 }, T + 3_000)).toEqual({ stage: "opening" });
  expect(agentStage({ ...base, runner_at: T + 2_000, started_at: T + 4_000 }, T + 5_000)).toEqual({ stage: "starting" });
  expect(agentStage({ ...base, runner_at: T + 2_000, started_at: T + 4_000, listening: true }, T + 6_000)).toEqual({ stage: "listening" });
});

test("each stage that takes too long says why", () => {
  expect(agentStage(base, T + STAGE_WAIT.sending + 1)).toEqual({ stage: "failed", reason: "runner" });
  expect(agentStage({ ...base, runner_at: T }, T + STAGE_WAIT.opening + 1)).toEqual({ stage: "failed", reason: "runner" });
  // Started, and its Claude did not bind the agent (its launch token): "bind"; it bound and does not listen: "listen".
  expect(agentStage({ ...base, runner_at: T, started_at: T }, T + STAGE_WAIT.starting + 1)).toEqual({ stage: "failed", reason: "bind" });
  expect(agentStage({ ...base, runner_at: T, started_at: T, bound: true }, T + STAGE_WAIT.starting + 1)).toEqual({ stage: "failed", reason: "listen" });
});

test("the machine offline, or its CLI too old for the desired list, fail at once", () => {
  expect(agentStage({ ...base, online: false }, T + 1)).toEqual({ stage: "failed", reason: "offline" });
  expect(agentStage({ ...base, cli_old: true }, T + 1)).toEqual({ stage: "failed", reason: "cli" });
});

test("a session opened by hand (not managed) has no stages: it listens or it idles", () => {
  expect(agentStage({ ...base, managed: false }, T + 10 * 60_000)).toEqual({ stage: "idle" });
  expect(agentStage({ ...base, managed: false, online: false }, T)).toEqual({ stage: "idle" });
  expect(agentStage({ ...base, managed: false, listening: true }, T)).toEqual({ stage: "listening" });
});

test("stages from an earlier turn on do not count; off and listening win", () => {
  expect(agentStage({ ...base, runner_at: T - 5, started_at: T - 4 }, T + 1)).toEqual({ stage: "sending" });
  expect(agentStage({ ...base, on: false }, T)).toEqual({ stage: "off" });
  expect(agentStage({ ...base, listening: true, online: false }, T)).toEqual({ stage: "listening" });
});

test("a client clock behind the server's still times out", () => {
  expect(agentStage({ ...base, server_now: T + STAGE_WAIT.sending + 1 }, T)).toEqual({ stage: "failed", reason: "runner" });
});

test("a removed agent: stopping until its runner confirms; offline waits; past STOP_WAIT or a kill error is failed", () => {
  const removed = { online: true, removed_at: T };
  expect(stopStage(removed, T + 1_000)).toEqual({ stage: "stopping" });
  expect(stopStage({ ...removed, online: false }, T + STOP_WAIT * 10)).toEqual({ stage: "stopping", reason: "offline" });
  expect(stopStage(removed, T + STOP_WAIT + 1)).toEqual({ stage: "failed", reason: "runner" });
  // The server's clock ahead of the app's: the age is never less than it says.
  expect(stopStage({ ...removed, server_now: T + STOP_WAIT + 1 }, T)).toEqual({ stage: "failed", reason: "runner" });
  expect(stopStage({ ...removed, error: "pid 300 (claude) still running after SIGKILL" }, T + 1)).toEqual({ stage: "failed", reason: "kill" });
});
