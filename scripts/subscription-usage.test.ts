// The plan usage a runner reports (shared/subscriptionUsage.ts): Claude Code's statusLine input, the end of a Codex
// rollout, the server's parse, the agent's entry from its machine's row, and the meters the agent's card shows. Also
// the account each entry belongs to (cli/usageAccount.ts): read from ~/.claude.json and ~/.codex/auth.json in a temp HOME.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  claudeAccountFromConfig,
  claudePlan,
  claudeUsageFromStatus,
  codexAccountFromAuth,
  codexUsageFromRollout,
  machineUsage,
  parseUsage,
  parseUsageAccount,
  usageKey,
} from "../shared/subscriptionUsage";
import { accountFiles, localAccounts } from "../cli/usageAccount";
import { parseReport } from "../src/desiredState";
import { AgentUsage, RoomAgentRow } from "../shared/schemas";
import * as z from "zod/mini";
import { usageMeters } from "../web/features/agents/model";
import { outWhen, planPace, USAGE_STALE } from "../web/features/agents/planPace";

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

const HOUR = 3600_000;
const DAY = 24 * HOUR;
/** A window read now, after `passed` of it. */
const at = (key: "five_hour" | "seven_day", pct: number, passed: number, age = 0) => {
  const now = Date.UTC(2026, 11, 14, 12); // a Monday
  const length = key === "five_hour" ? 5 * HOUR : 7 * DAY;
  return planPace(key, { pct, resets_at: (now - age - passed + length) / 1000 }, now - age, now);
};

test("the plan's pace: 21% used at 95% of the week ends near 22%, so about 78% is left", () => {
  const p = at("seven_day", 21, 0.95 * 7 * DAY)!;
  expect(p.pace).toBeCloseTo(95);
  expect(p.end).toBeCloseTo(22.1, 1);
  expect(p).toMatchObject({ state: "left", left: 78 });
  // Before half of the window, steps of 5: 10% at 30% ends at 33%, so 65% and not 67%.
  expect(at("seven_day", 10, 0.3 * 7 * DAY)).toMatchObject({ state: "left", left: 65 });
  // Nothing used is all left, with no division by zero.
  expect(at("five_hour", 0, 3 * HOUR)).toMatchObject({ end: 0, state: "left", left: 100 });
});

test("the plan's pace: 95 to 105 is on pace; above it, the time it runs out", () => {
  expect(at("five_hour", 57, 3 * HOUR)!.state).toBe("on"); // ends at 95
  expect(at("five_hour", 63, 3 * HOUR)!.state).toBe("on"); // ends at 105
  expect(at("five_hour", 56, 3 * HOUR)!.state).toBe("left");
  expect(at("five_hour", 64, 3 * HOUR)!.state).toBe("out");
  // 80% in 3 h from 09:00 is out 3 h 45 after the start: 12:45, so 12:50 in steps of 10 minutes.
  expect(at("five_hour", 80, 3 * HOUR)).toMatchObject({ state: "out", out: Date.UTC(2026, 11, 14, 12, 50) });
  // The nearest step (12:00) is not after now: the next one. An end before now says nothing.
  expect(at("five_hour", 99, 3 * HOUR)).toMatchObject({ state: "out", out: Date.UTC(2026, 11, 14, 12, 10) });
  expect(at("five_hour", 99, 3 * HOUR, 30 * 60_000)).toBeNull();
  // 60% in 3 days is out 5 days after the start: Wednesday at noon.
  const out = at("seven_day", 60, 3 * DAY)!;
  expect(out).toMatchObject({ state: "out", out: Date.UTC(2026, 11, 16, 12) });
});

test("no projection: a window that just started, an old reading, a reset after it, missing data, a used-up plan", () => {
  expect(at("seven_day", 5, DAY - 1000)).toBeNull();
  expect(at("seven_day", 5, DAY)).not.toBeNull();
  expect(at("five_hour", 5, HOUR - 1000)).toBeNull();
  expect(at("five_hour", 5, HOUR)).not.toBeNull();
  expect(at("seven_day", 5, 2 * DAY, USAGE_STALE)).not.toBeNull();
  expect(at("seven_day", 5, 2 * DAY, USAGE_STALE + 1000)).toBeNull();
  expect(at("seven_day", 5, 2 * DAY, -USAGE_STALE - 1000)).toBeNull(); // the computer's clock is ahead
  expect(at("five_hour", 5, 5 * HOUR)).toBeNull(); // the reset is now
  expect(at("five_hour", 5, 5 * HOUR - 60_000, 2 * 60_000)).toBeNull(); // it reset after the reading
  expect(at("five_hour", 5, -60_000)).toBeNull(); // the reset is more than a window away
  expect(planPace("five_hour", { pct: 5, resets_at: 0 }, 1, 1)).toBeNull();
  expect(at("five_hour", 100, 3 * HOUR)).toBeNull();
});

test("a reading whose 5 hours had already reset when it was sent is old: no projection for the week either", () => {
  const now = 1_800_000_000_000;
  const seven_day = { pct: 21, resets_at: now / 1000 + 8 * 3600 };
  const week = (five: number, read: number) =>
    usageMeters({ five_hour: { pct: 99, resets_at: five / 1000 }, seven_day, at: read }, "en", now)!.meters.find((m) => m.key === "seven_day")!.pace;
  expect(week(now - 2 * 60_000, now - 60_000)).toBeNull();
  // It reset after the reading: the week's number is good.
  expect(week(now - 60_000, now - 2 * 60_000)?.state).toBe("left");
});

test("when the plan runs out, in Portuguese and English", () => {
  const t = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).getTime();
  expect(outWhen("seven_day", t(17, 15), "pt")).toBe("quinta às 15h");
  expect(outWhen("seven_day", t(19, 1), "pt")).toBe("sábado à 1h");
  expect(outWhen("five_hour", t(17, 15, 10), "pt")).toBe("às 15h10");
  expect(outWhen("seven_day", t(17, 15), "en")).toBe("Thursday at 3 PM");
  expect(outWhen("five_hour", t(17, 15, 10), "en")).toBe("at 3:10 PM");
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

// The accounts (fake fixtures only). A JWT as Codex keeps it: header.payload.signature, base64url, not checked.
const b64url = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (claims: unknown) => `${b64url({ alg: "RS256" })}.${b64url(claims)}.c2lnbmF0dXJl`;
const codexAuth = (claims: unknown) => ({
  auth_mode: "chatgpt",
  OPENAI_API_KEY: null,
  tokens: { id_token: jwt(claims), access_token: "fake-access", refresh_token: "fake-refresh", account_id: "acc_1" },
});
const claudeConfig = (o: Record<string, unknown>) => ({
  numStartups: 3,
  projects: { "/x": { hasTrustDialogAccepted: true } },
  oauthAccount: { accountUuid: "u_1", emailAddress: "dev@example.com", ...o },
});

test("Claude Code's plan: the org's type, else the rate limit tier; nothing when neither says it", () => {
  expect(claudePlan({ organizationType: "claude_max", userRateLimitTier: "default_claude_max_20x" })).toBe("Max 20x");
  expect(claudePlan({ organizationType: "claude_max" })).toBe("Max");
  expect(claudePlan({ organizationType: "claude_pro" })).toBe("Pro");
  expect(claudePlan({ organizationType: "claude_team", seatTier: "team_tier_1", userRateLimitTier: "default_claude_max_5x" })).toBe("Team");
  expect(claudePlan({ organizationType: "claude_enterprise" })).toBe("Enterprise");
  expect(claudePlan({ seatTier: "team_tier_1" })).toBe("Team");
  expect(claudePlan({ userRateLimitTier: "default_claude_max_5x" })).toBe("Max 5x");
  expect(claudePlan({ billingType: "stripe_subscription", organizationRateLimitTier: "default_raven" })).toBeUndefined();
  expect(claudePlan({})).toBeUndefined();
});

test("the accounts' parse: email, plan and org from each client's file; never a token", () => {
  expect(
    claudeAccountFromConfig(claudeConfig({ organizationType: "claude_max", userRateLimitTier: "default_claude_max_5x", organizationName: "Acme" })),
  ).toEqual({ email: "dev@example.com", plan: "Max 5x", org: "Acme" });
  expect(claudeAccountFromConfig(claudeConfig({}))).toEqual({ email: "dev@example.com" });
  expect(claudeAccountFromConfig({ projects: {} })).toBeUndefined(); // logged out (or an API key)
  expect(claudeAccountFromConfig(claudeConfig({ emailAddress: "not an email" }))).toBeUndefined();
  expect(claudeAccountFromConfig(null)).toBeUndefined();
  const codex = codexAuth({ email: "dev@example.com", "https://api.openai.com/auth": { chatgpt_plan_type: "pro", chatgpt_user_id: "u" } });
  expect(codexAccountFromAuth(codex)).toEqual({ email: "dev@example.com", plan: "Pro" });
  expect(JSON.stringify(codexAccountFromAuth(codex))).not.toContain("fake-");
  expect(codexAccountFromAuth(codexAuth({ email: "dev@example.com" }))).toEqual({ email: "dev@example.com" });
  expect(codexAccountFromAuth({ auth_mode: "apikey", OPENAI_API_KEY: "sk-fake", tokens: null })).toBeUndefined();
  expect(codexAccountFromAuth({ tokens: { id_token: "no-dots" } })).toBeUndefined();
  expect(codexAccountFromAuth({ tokens: { id_token: "a.!!!.c" } })).toBeUndefined();
  expect(codexAccountFromAuth({ tokens: { id_token: `a.${Buffer.from("{broken").toString("base64url")}.c` } })).toBeUndefined();
  // The server's parse: only a sane email; a plan of words; an org without control characters.
  expect(parseUsageAccount({ email: "dev@example.com", plan: "Max 5x", org: " Acme\n ", token: "x" })).toEqual({ email: "dev@example.com", plan: "Max 5x", org: "Acme" });
  expect(parseUsageAccount({ email: "dev@example.com", plan: "<b>", org: "x".repeat(81) })).toEqual({ email: "dev@example.com" });
  expect(parseUsageAccount({ email: "nope" })).toBeUndefined();
  expect(parseUsageAccount("dev@example.com")).toBeUndefined();
});

const home = mkdtempSync(join(tmpdir(), "usage-account-"));
afterAll(() => rmSync(home, { recursive: true, force: true }));

test("the runner reads both files in a temp HOME; missing and broken files are no account", () => {
  const env = {};
  const f = accountFiles(home, env);
  expect(f).toEqual({ claude: join(home, ".claude.json"), codex: join(home, ".codex", "auth.json") });
  expect(accountFiles(home, { CLAUDE_CONFIG_DIR: "/c", CODEX_HOME: "/x" })).toEqual({ claude: "/c/.claude.json", codex: "/x/auth.json" });
  expect(localAccounts(home, env)).toEqual({});
  writeFileSync(f.claude, JSON.stringify(claudeConfig({ organizationType: "claude_pro", organizationName: "Acme" })));
  mkdirSync(join(home, ".codex"));
  writeFileSync(f.codex, JSON.stringify(codexAuth({ email: "codex@example.com", "https://api.openai.com/auth": { chatgpt_plan_type: "plus" } })));
  const both = localAccounts(home, env);
  expect(both.claude?.account).toEqual({ email: "dev@example.com", plan: "Pro", org: "Acme" });
  expect(both.codex?.account).toEqual({ email: "codex@example.com", plan: "Plus" });
  expect(both.claude!.at).toBeGreaterThan(0);
  // A change of account is read again (a new size or time), and changes the runner's key.
  writeFileSync(f.claude, JSON.stringify(claudeConfig({ emailAddress: "other@example.com", organizationType: "claude_max" })));
  utimesSync(f.claude, new Date(), new Date(Date.now() + 5_000));
  const next = localAccounts(home, env);
  expect(next.claude?.account).toEqual({ email: "other@example.com", plan: "Max" });
  const entry = (a: typeof next.claude) => ({ claude: { five_hour: { pct: 5, resets_at: 1 }, at: 1_000, account: a!.account } });
  expect(usageKey(entry(both.claude))).not.toBe(usageKey(entry(next.claude)));
  expect(usageKey(entry(next.claude))).toBe(usageKey(entry(localAccounts(home, env).claude)));
  // Broken: not JSON, the wrong shape, a directory.
  writeFileSync(f.claude, "{not json");
  writeFileSync(f.codex, JSON.stringify({ tokens: { id_token: 42 } }));
  expect(localAccounts(home, env)).toEqual({});
  rmSync(f.claude);
  mkdirSync(f.claude);
  writeFileSync(f.codex, "[]");
  expect(localAccounts(home, env)).toEqual({});
});

test("the account goes through the report, the machine's row and the API shape; an older runner sends none", () => {
  const account = { email: "dev@example.com", plan: "Max 5x", org: "Acme" };
  const report = parseReport({
    v: "1.10.112",
    agents: [],
    usage: { claude: { five_hour: { pct: 30, resets_at: 2 }, at: 5, account: { ...account, token: "fake" } }, codex: { at: 6, account: { email: "codex@example.com" } } },
  });
  expect(report?.usage).toEqual({
    claude: { five_hour: { pct: 30, resets_at: 2 }, at: 5, account },
    codex: { at: 6, account: { email: "codex@example.com" } },
  });
  const row = JSON.stringify(report?.usage);
  expect(machineUsage(row, "claude")?.account).toEqual(account);
  expect(machineUsage(row, "codex")).toEqual({ at: 6, account: { email: "codex@example.com" } });
  const api = z.parse(AgentUsage, machineUsage(row, "claude"));
  expect(api.account).toEqual(account);
  expect(z.safeParse(z.pick(RoomAgentRow, { usage: true }), { usage: machineUsage(row, "codex") }).success).toBe(true);
  // An older runner: no account, as before; an entry with neither usage nor an account is still dropped.
  expect(parseReport({ v: "1.10.111", agents: [], usage: { claude: { five_hour: { pct: 1, resets_at: 1 }, at: 1 } } })?.usage).toEqual({
    claude: { five_hour: { pct: 1, resets_at: 1 }, at: 1 },
  });
  expect(parseUsage({ claude: { at: 1, account: { email: "bad" } } })).toBeUndefined();
});
