// Subscription usage of a machine (Dec 2026): how much of the plan's 5-hour and weekly windows the Claude Code and
// Codex accounts on that computer used. The runner reads it locally and sends it in its report (src/desiredState.ts);
// the server keeps it per machine (machines.usage) and the agents list shows it under each agent. It is account-level:
// every agent of the same account on that computer shows the same numbers. Only percents and times go up.

/** One window: percent used (0-100) and its reset (epoch seconds, 0 = unknown). */
export type UsageWindow = { pct: number; resets_at: number };
/** One account's usage, read at `at` (epoch ms). `plan` is Codex's plan_type ("plus", "pro"), when it says. */
export type UsageEntry = {
  five_hour?: UsageWindow;
  seven_day?: UsageWindow;
  at: number;
  plan?: string;
};
export type SubscriptionUsage = { claude?: UsageEntry; codex?: UsageEntry };
export const USAGE_CLIENTS = ["claude", "codex"] as const;
const WINDOWS = ["five_hour", "seven_day"] as const;

const finite = (x: unknown): x is number =>
  typeof x === "number" && Number.isFinite(x);
const window = (pct: unknown, resets: unknown): UsageWindow | undefined =>
  finite(pct)
    ? {
        pct: Math.max(0, Math.min(100, Math.round(pct))),
        resets_at: finite(resets) && resets > 0 ? Math.round(resets) : 0,
      }
    : undefined;

/** An entry as the server takes it (from a report or the machines row): anything odd is dropped. */
export function parseUsageEntry(raw: unknown): UsageEntry | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  const o = raw as Record<string, unknown>;
  if (!finite(o.at) || o.at <= 0) return;
  const out: UsageEntry = { at: Math.round(o.at) };
  for (const k of WINDOWS) {
    const w = o[k] as Record<string, unknown> | null | undefined;
    const v =
      w && typeof w === "object" ? window(w.pct, w.resets_at) : undefined;
    if (v) out[k] = v;
  }
  if (!out.five_hour && !out.seven_day) return;
  if (typeof o.plan === "string" && /^[\w-]{1,24}$/.test(o.plan))
    out.plan = o.plan;
  return out;
}
/** The usage as the server takes it. undefined = none sent (an older runner, or nothing known). */
export function parseUsage(raw: unknown): SubscriptionUsage | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  const out: SubscriptionUsage = {};
  for (const c of USAGE_CLIENTS) {
    const e = parseUsageEntry((raw as Record<string, unknown>)[c]);
    if (e) out[c] = e;
  }
  return out.claude || out.codex ? out : undefined;
}

/** Claude Code's statusLine input: `rate_limits.{five_hour,seven_day}.{used_percentage,resets_at}` (Claude.ai plans
 *  only; absent before the first answer of a session or on an API key). */
export function claudeUsageFromStatus(
  input: unknown,
  now = Date.now(),
): UsageEntry | undefined {
  const r = (input as { rate_limits?: Record<string, unknown> } | null)
    ?.rate_limits;
  if (!r || typeof r !== "object") return;
  const out: UsageEntry = { at: now };
  for (const k of WINDOWS) {
    const l = r[k] as Record<string, unknown> | undefined;
    const v = l ? window(l.used_percentage, Number(l.resets_at)) : undefined;
    if (v) out[k] = v;
  }
  return out.five_hour || out.seven_day ? out : undefined;
}

/** The window a Codex limit is, by its length: 300 min = 5 hours, 10080 min = a week. Not by primary/secondary: a
 *  plan with only the weekly limit sends it as primary. */
const codexWindow = (minutes: unknown) =>
  minutes === 300 ? "five_hour" : minutes === 10080 ? "seven_day" : undefined;

/** The limits of the newest `token_count` event in the text of a Codex rollout (~/.codex/sessions/**\/*.jsonl), read
 *  from its end. `at` is that event's time. An older Codex sent `resets_in_seconds`, not `resets_at`. */
export function codexUsageFromRollout(text: string): UsageEntry | undefined {
  const lines = text.split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (!line.includes('"token_count"') || !line.includes('"rate_limits"'))
      continue;
    let j: { timestamp?: unknown; payload?: { rate_limits?: unknown } };
    try {
      j = JSON.parse(line);
    } catch {
      continue;
    }
    const rl = j.payload?.rate_limits as Record<string, unknown> | undefined;
    if (!rl || typeof rl !== "object") continue;
    const t = Date.parse(String(j.timestamp ?? ""));
    const at = Number.isFinite(t) ? t : 0;
    const out: UsageEntry = { at };
    for (const slot of ["primary", "secondary"]) {
      const l = rl[slot] as Record<string, unknown> | null | undefined;
      const k =
        l && typeof l === "object" ? codexWindow(l.window_minutes) : undefined;
      if (!l || !k) continue;
      const resets = finite(l.resets_at)
        ? l.resets_at
        : finite(l.resets_in_seconds) && at
          ? at / 1000 + l.resets_in_seconds
          : 0;
      const v = window(l.used_percent, resets);
      if (v) out[k] = v;
    }
    if (typeof rl.plan_type === "string" && /^[\w-]{1,24}$/.test(rl.plan_type))
      out.plan = rl.plan_type;
    if (out.five_hour || out.seven_day) return out;
  }
}

/** The usage an agent of this kind shows: its client's account on its machine. */
export const usageFor = (
  usage: SubscriptionUsage | undefined,
  kind: string,
): UsageEntry | undefined =>
  kind === "claude"
    ? usage?.claude
    : kind === "codex"
      ? usage?.codex
      : undefined;

/** An agent's usage from its machine's row (machines.usage, JSON): its client's entry. */
export const machineUsage = (raw: string | null, kind: string) => {
  try {
    return usageFor(parseUsage(raw ? JSON.parse(raw) : null), kind);
  } catch {
    return undefined;
  }
};

/** The key the runner compares to send a report again: the numbers, and the read time in 10-minute steps (so the
 *  app's "as of" moves while the numbers stay). */
export const usageKey = (usage: SubscriptionUsage | undefined) =>
  JSON.stringify(
    USAGE_CLIENTS.map((c) => {
      const e = usage?.[c];
      return e
        ? [e.five_hour, e.seven_day, e.plan, Math.floor(e.at / 600_000)]
        : null;
    }),
  );
