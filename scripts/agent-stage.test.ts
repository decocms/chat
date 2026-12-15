// The opening stages of an agent in a room (shared/agentStage.ts, owner Dec 2026): sent → the runner acked → its
// Claude started → listening, each with a time limit and the reason when it fails.
import { expect, test } from "bun:test";
import { STAGE_WAIT, agentStage, switchShown, type StageInput } from "../shared/agentStage";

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

test("a session opened by hand (not managed): it listens or works, else it waits for its session, then fails", () => {
  const hand = { ...base, managed: false };
  expect(agentStage({ ...hand, listening: true }, T)).toEqual({ stage: "listening" });
  expect(agentStage({ ...hand, working: true }, T + 3600_000)).toEqual({ stage: "working" });
  expect(agentStage(hand, T + 1_000)).toEqual({ stage: "waiting" });
  expect(agentStage({ ...hand, online: false }, T + 1_000)).toEqual({ stage: "waiting" });
  expect(agentStage(hand, T + STAGE_WAIT.waiting + 1)).toEqual({ stage: "failed", reason: "session" });
  // It ran in this turn on and went quiet, or its Claude exited: it fell.
  expect(agentStage({ ...hand, ran: true }, T + STAGE_WAIT.waiting + 1)).toEqual({ stage: "failed", reason: "ended" });
  expect(agentStage({ ...hand, ran: true, ended: true }, T + 1_000)).toEqual({ stage: "failed", reason: "ended" });
});

test("on and not listening does not stay: working holds, a dropped hub reconnects for a while, a Claude that ran and exited fails", () => {
  const running = { ...base, runner_at: T, started_at: T, bound: true };
  expect(agentStage({ ...running, working: true }, T + 3600_000)).toEqual({ stage: "working" });
  expect(agentStage({ ...running, ran: true, ended: true }, T + 1_000)).toEqual({ stage: "failed", reason: "ended" });
  // An older session of the agent that exits after the switch (ran is false) does not fail the new launch.
  expect(agentStage({ ...running, ended: true }, T + 1_000)).toEqual({ stage: "starting" });
  expect(agentStage({ ...running, online: false, down_at: T + 1_000 }, T + 60_000)).toEqual({ stage: "reconnecting" });
  expect(agentStage({ ...running, online: false, down_at: T + 1_000 }, T + 1_000 + STAGE_WAIT.reconnecting + 1)).toEqual({ stage: "failed", reason: "offline" });
  // The app shows the switch on only while it holds.
  expect(switchShown(agentStage(running, T + 1_000))).toBe(true);
  expect(switchShown(agentStage({ ...running, ran: true, ended: true }, T + 1_000))).toBe(false);
  expect(switchShown(agentStage({ ...running, on: false }, T))).toBe(false);
});

test("stages from an earlier turn on do not count; off and listening win", () => {
  expect(agentStage({ ...base, runner_at: T - 5, started_at: T - 4 }, T + 1)).toEqual({ stage: "sending" });
  expect(agentStage({ ...base, on: false }, T)).toEqual({ stage: "off" });
  expect(agentStage({ ...base, listening: true, online: false }, T)).toEqual({ stage: "listening" });
});

test("a client clock behind the server's still times out", () => {
  expect(agentStage({ ...base, server_now: T + STAGE_WAIT.sending + 1 }, T)).toEqual({ stage: "failed", reason: "runner" });
});

test("a runner's Claude that ends (an app restart or update) has STAGE_WAIT.starting from its end to come back", () => {
  const ended = { ...base, runner_at: T, started_at: T, ran: true, ended: true, ended_at: T + 60_000 };
  // Its runner did not reopen it yet: it waits, then it fails.
  expect(agentStage(ended, T + 61_000)).toEqual({ stage: "starting" });
  expect(agentStage(ended, T + 60_000 + STAGE_WAIT.starting + 1)).toEqual({ stage: "failed", reason: "ended" });
  // The machine is offline: no runner reopens it.
  expect(agentStage({ ...ended, online: false }, T + 61_000)).toEqual({ stage: "failed", reason: "ended" });
  // Its runner reopened the terminal after the end (started_at > ended_at): it starts, with the time of that start.
  const reopened = { ...ended, started_at: T + 66_000 };
  expect(agentStage(reopened, T + 60_000 + STAGE_WAIT.starting + 1)).toEqual({ stage: "starting" });
  expect(agentStage(reopened, T + 66_000 + STAGE_WAIT.starting + 1)).toEqual({ stage: "failed", reason: "ended" });
  // A session opened by hand has no runner to reopen it: it fails at once.
  expect(agentStage({ ...ended, managed: false }, T + 61_000)).toEqual({ stage: "failed", reason: "ended" });
});
