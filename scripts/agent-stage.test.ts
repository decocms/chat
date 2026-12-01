// The opening stages of an agent in a room (shared/agentStage.ts) and when the runner reopens a room's agent so it
// takes its seat (cli/seatRestart.ts), room f94aedb83899 (Dec 2026).
import { expect, test } from "bun:test";
import { STAGE_WAIT, agentStage, type StageInput } from "../shared/agentStage";
import {
  DEAF_BEFORE_RESTART,
  OPEN_GRACE,
  seatRow,
  shouldReopenForSeat,
  type SeatRestartInput,
} from "../cli/seatRestart";

const T = 1_800_000_000_000;
const base: StageInput = {
  on: true,
  online: true,
  listening: false,
  acks: true,
  switched_at: T,
};

test("a runner that acks: sending, then opening on its machine, then starting, then listening", () => {
  expect(agentStage(base, T + 1_000)).toEqual({ stage: "sending" });
  expect(agentStage({ ...base, runner_at: T + 2_000 }, T + 3_000)).toEqual({
    stage: "opening",
  });
  expect(
    agentStage(
      { ...base, runner_at: T + 2_000, started_at: T + 4_000 },
      T + 5_000,
    ),
  ).toEqual({ stage: "starting" });
  expect(
    agentStage(
      { ...base, runner_at: T + 2_000, started_at: T + 4_000, listening: true },
      T + 6_000,
    ),
  ).toEqual({ stage: "listening" });
});

test("each stage that takes too long says why", () => {
  expect(agentStage(base, T + STAGE_WAIT.sending + 1)).toEqual({
    stage: "failed",
    reason: "runner",
  });
  expect(
    agentStage({ ...base, runner_at: T }, T + STAGE_WAIT.opening + 1),
  ).toEqual({ stage: "failed", reason: "runner" });
  expect(
    agentStage(
      { ...base, runner_at: T, started_at: T },
      T + STAGE_WAIT.starting + 1,
    ),
  ).toEqual({ stage: "failed", reason: "listen" });
  // Its machine is offline: said at once, whatever the stage.
  expect(agentStage({ ...base, online: false }, T + 1_000)).toEqual({
    stage: "failed",
    reason: "offline",
  });
});

test("an older runner (no acks) skips opening on the machine", () => {
  const old = { ...base, acks: false };
  expect(agentStage(old, T + 1_000)).toEqual({ stage: "sending" });
  expect(agentStage(old, T + 30_000)).toEqual({ stage: "starting" });
  expect(agentStage(old, T + STAGE_WAIT.legacy + 1)).toEqual({
    stage: "failed",
    reason: "listen",
  });
  // A seat switched on before the stages existed: no time to count from, no error.
  expect(
    agentStage({ ...old, switched_at: null }, T + 10 * STAGE_WAIT.legacy),
  ).toEqual({ stage: "starting" });
});

test("stages from an earlier turn on do not count; off and listening win", () => {
  expect(
    agentStage({ ...base, runner_at: T - 5, started_at: T - 4 }, T + 1_000),
  ).toEqual({ stage: "sending" });
  expect(agentStage({ ...base, on: false }, T)).toEqual({ stage: "off" });
  expect(agentStage({ ...base, online: false, listening: true }, T)).toEqual({
    stage: "listening",
  });
});

test("a client clock behind the server's still times out", () => {
  expect(
    agentStage({ ...base, server_now: T + STAGE_WAIT.sending + 1 }, T),
  ).toEqual({ stage: "failed", reason: "runner" });
});

const NOW = T + 10 * 60_000;
const deaf: SeatRestartInput = {
  on: true,
  deafSince: NOW - DEAF_BEFORE_RESTART,
  seat: "23fe4318-0000-4000-8000-000000000000:" + "a".repeat(32),
  free: true,
  promptedAt: NOW - OPEN_GRACE,
  restarting: false,
};

test("the runner reopens its own deaf Claude that has no seat (opened before seats), once it is free", () => {
  expect(shouldReopenForSeat(deaf, NOW)).toBe(true);
  expect(
    shouldReopenForSeat(
      { ...deaf, openedSeat: "older:" + "b".repeat(32) },
      NOW,
    ),
  ).toBe(true);
});

test("the runner leaves alone a Claude that has its seat, one the person opened, one that works, or one that listens", () => {
  expect(shouldReopenForSeat({ ...deaf, openedSeat: deaf.seat }, NOW)).toBe(
    false,
  );
  expect(shouldReopenForSeat({ ...deaf, adopted: true }, NOW)).toBe(false);
  expect(shouldReopenForSeat({ ...deaf, free: false }, NOW)).toBe(false);
  expect(shouldReopenForSeat({ ...deaf, deafSince: undefined }, NOW)).toBe(
    false,
  );
  expect(shouldReopenForSeat({ ...deaf, on: false }, NOW)).toBe(false);
  expect(shouldReopenForSeat({ ...deaf, seat: undefined }, NOW)).toBe(false);
  expect(shouldReopenForSeat({ ...deaf, restarting: true }, NOW)).toBe(false);
});

test("the runner waits: deaf only a moment, or just opened or asked", () => {
  expect(
    shouldReopenForSeat(
      { ...deaf, deafSince: NOW - DEAF_BEFORE_RESTART + 1 },
      NOW,
    ),
  ).toBe(false);
  expect(
    shouldReopenForSeat({ ...deaf, promptedAt: NOW - OPEN_GRACE + 1 }, NOW),
  ).toBe(false);
});

test("the seat row the runner acks is the part of DECO_CHAT_SEAT before ':'", () => {
  expect(seatRow(deaf.seat)).toBe("23fe4318-0000-4000-8000-000000000000");
  expect(seatRow("nonsense")).toBeUndefined();
  expect(seatRow(undefined)).toBeUndefined();
});
