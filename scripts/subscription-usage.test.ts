// The plan usage a runner reports (shared/subscriptionUsage.ts): Claude Code's statusLine input, the end of a Codex
// rollout, the server's parse, the agent's entry from its machine's row, and the meters the agent's card shows.
import { expect, test } from "bun:test";
import {
  claudeUsageFromStatus,
  codexUsageFromRollout,
  machineUsage,
  parseUsage,
  usageKey,
} from "../shared/subscriptionUsage";
import { AgentUsage, RoomAgentRow } from "../shared/schemas";
import * as z from "zod/mini";
import { USAGE_STALE, usageMeters } from "../web/features/agents/model";

test("Claude Code's statusLine input: both windows, rounded; nothing without rate_limits", () => {
  const input = {
    session_id: "abc12345",
    rate_limits: {
      five_hour: { used_percentage: 23.5, resets_at: 1_800_000_000 },
      seven_day: { used_percentage: 41.2, resets_at: 1_800_300_000 },
    },
  };
  expect(claudeUsageFromStatus(input, 7)).toEqual({
    five_hour: { pct: 24, resets_at: 1_800_000_000 },
    seven_day: { pct: 41, resets_at: 1_800_300_000 },
    at: 7,
  });
  expect(claudeUsageFromStatus({ rate_limits: { seven_day: { used_percentage: 5 } } }, 7)).toEqual({ seven_day: { pct: 5, resets_at: 0 }, at: 7 });
  expect(claudeUsageFromStatus({ session_id: "abc12345" })).toBeUndefined();
  expect(claudeUsageFromStatus({ rate_limits: {} })).toBeUndefined();
});

const tokenCount = (rate_limits: unknown, timestamp = "2026-11-24T20:17:00.000Z") =>
  JSON.stringify({ timestamp, type: "event_msg", payload: { type: "token_count", info: null, rate_limits } });

test("a Codex rollout: the newest token_count with limits, mapped by window length, not by slot", () => {
  const text = [
    JSON.stringify({ type: "session_meta", payload: { cwd: "/x" } }),
    tokenCount({ primary: { used_percent: 1, window_minutes: 300, resets_at: 1 } }, "2026-11-24T10:00:00.000Z"),
    // A weekly-only plan sends the week as primary.
    tokenCount({ primary: { used_percent: 8.0, window_minutes: 10080, resets_at: 1796040880 }, secondary: null, plan_type: "pro" }),
    JSON.stringify({ type: "event_msg", payload: { type: "token_count", info: {} } }),
    '{"broken',
    "",
  ].join("\n");
  expect(codexUsageFromRollout(text)).toEqual({
    seven_day: { pct: 8, resets_at: 1796040880 },
    at: Date.parse("2026-11-24T20:17:00.000Z"),
    plan: "pro",
  });
  // Both windows, swapped slots; an older Codex's resets_in_seconds counts from the event's time.
  const both = codexUsageFromRollout(
    tokenCount({
      primary: { used_percent: 70, window_minutes: 10080, resets_at: 1_800_000_000 },
      secondary: { used_percent: 12.4, window_minutes: 300, resets_in_seconds: 600 },
    }),
  );
  expect(both?.seven_day).toEqual({ pct: 70, resets_at: 1_800_000_000 });
  expect(both?.five_hour).toEqual({ pct: 12, resets_at: Date.parse("2026-11-24T20:17:00.000Z") / 1000 + 600 });
  // An unknown window length is not guessed.
  expect(codexUsageFromRollout(tokenCount({ primary: { used_percent: 5, window_minutes: 60 } }))).toBeUndefined();
  expect(codexUsageFromRollout("")).toBeUndefined();
});

test("the server's parse and the agent's entry: by kind, from its machine's row; the API shape takes it", () => {
  const row = JSON.stringify({
    claude: { five_hour: { pct: 30, resets_at: 2 }, at: 5 },
    codex: { seven_day: { pct: 9, resets_at: 3 }, at: 6, plan: "plus" },
  });
  expect(machineUsage(row, "claude")).toEqual({ five_hour: { pct: 30, resets_at: 2 }, at: 5 });
  expect(machineUsage(row, "codex")).toEqual({ seven_day: { pct: 9, resets_at: 3 }, at: 6, plan: "plus" });
  expect(machineUsage(row, "opencode")).toBeUndefined();
  expect(machineUsage(null, "claude")).toBeUndefined();
  expect(machineUsage("{not json", "claude")).toBeUndefined();
  expect(parseUsage({ claude: { five_hour: { pct: 1, resets_at: 1 } } })).toBeUndefined(); // no `at`
  expect(parseUsage({ codex: { five_hour: { pct: 1 }, at: 1, plan: "a b" } })).toEqual({ codex: { five_hour: { pct: 1, resets_at: 0 }, at: 1 } });
  expect(z.safeParse(AgentUsage, machineUsage(row, "codex")).success).toBe(true);
  expect(z.safeParse(z.pick(RoomAgentRow, { usage: true }), { usage: machineUsage(row, "claude") }).success).toBe(true);
});

test("the runner's key: the same numbers in the same 10 minutes are no change", () => {
  const u = (pct: number, at: number) => ({ claude: { five_hour: { pct, resets_at: 1 }, at } });
  expect(usageKey(u(5, 1_000))).toBe(usageKey(u(5, 2_000)));
  expect(usageKey(u(5, 1_000))).not.toBe(usageKey(u(6, 1_000)));
  expect(usageKey(u(5, 1_000))).not.toBe(usageKey(u(5, 1_000 + 600_000)));
  expect(usageKey(undefined)).toBe(usageKey(undefined));
});

test("the agent's meters: 5h then week, a reset window leaves, the age and staleness", () => {
  const now = 1_800_000_000_000;
  const usage = {
    five_hour: { pct: 42, resets_at: now / 1000 + 3600 },
    seven_day: { pct: 130, resets_at: now / 1000 + 86400 },
    at: now - 5 * 60_000,
  };
  const m = usageMeters(usage, "en", now)!;
  expect(m.meters.map((x) => [x.key, x.pct])).toEqual([["five_hour", 42], ["seven_day", 100]]);
  expect(m.meters.every((x) => x.resets.length > 0)).toBe(true);
  expect(m.age).toBe("5 min");
  expect(m.stale).toBe(false);
  const old = usageMeters({ ...usage, five_hour: { pct: 99, resets_at: now / 1000 - 1 }, at: now - USAGE_STALE - 1 }, "en", now)!;
  expect(old.meters.map((x) => x.key)).toEqual(["seven_day"]);
  expect(old.stale).toBe(true);
  expect(usageMeters({ five_hour: { pct: 1, resets_at: 1 }, at: now }, "en", now)).toBeNull();
  expect(usageMeters(undefined, "en", now)).toBeNull();
});

test("the agent's card gets its usage from your own agents' rows (mine), never another person's agent", async () => {
  const { agentLive } = await import("../web/features/profile/agentLive");
  const usage = { five_hour: { pct: 42, resets_at: 2 }, at: 5 };
  const mine = {
    id: "a_1",
    name: "claude",
    kind: "claude",
    machine: "m_1",
    machine_name: "Mac",
    managed: true,
    on: true,
    listening: true,
    usage,
  } as unknown as RoomAgentRow;
  const presence = { agents: [], sandboxes: [], mine: [mine] };
  expect(agentLive({ presence, me: "me@x", now: 10 }, "me@x", "claude")?.usage).toEqual(usage);
  expect(agentLive({ presence: { ...presence, mine: [{ ...mine, usage: undefined }] }, me: "me@x", now: 10 }, "me@x", "claude")?.usage).toBeNull();
  // Another person's agent of the same @name: not your row, no usage.
  expect(agentLive({ presence, me: "other@x", now: 10 }, "me@x", "claude")?.usage ?? null).toBeNull();
});
