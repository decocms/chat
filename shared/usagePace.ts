// The pace of a plan's weekly usage (the smart Inbox, flag smart_inbox, approved mock v5): how much of the week is used,
// how much the same pace would have used by now ("esperado hoje"), and what is left at the end of the week if the pace
// stays ("no ritmo atual, sobra X%"). From the usage the runner already reports (shared/subscriptionUsage.ts). Pure:
// the web (smart-inbox/usage.ts) and the agent's `my_work` (src/myWork.ts) read the same numbers.
import type { UsageEntry } from "./subscriptionUsage";

export const WEEK_MS = 7 * 24 * 3600_000;
/** Before this part of the week has passed, a projection says too little (a 1% use in the first hour reads as 168%). */
const EARLY = 0.03;

export type UsagePace = {
  /** % of the week used. */
  week: number;
  /** % of the week passed: what the same pace each day would have used by now. null: the reset time is unknown. */
  expected: number | null;
  /** % left at the week's end at this pace (0 when it runs out first). null: too early or the reset is unknown. */
  left: number | null;
  /** When it runs out at this pace (epoch ms), when that is before the reset. */
  outAt: number | null;
  /** The week's reset (epoch ms), 0 = unknown. */
  resetsAt: number;
  /** % of the 5-hour window used, and its reset (epoch ms), when the plan has one and it has not reset. */
  fiveHour: { pct: number; resetsAt: number } | null;
};

/** The pace of one account's usage, or null when there is no weekly reading (or its week already reset). */
export function usagePace(
  usage: UsageEntry | undefined | null,
  now = Date.now(),
): UsagePace | null {
  const w = usage?.seven_day;
  if (!w) return null;
  const resetsAt = w.resets_at ? w.resets_at * 1000 : 0;
  if (resetsAt && resetsAt < now) return null;
  const five = usage?.five_hour;
  const fiveAt = five?.resets_at ? five.resets_at * 1000 : 0;
  const fiveHour =
    five && !(fiveAt && fiveAt < now)
      ? { pct: five.pct, resetsAt: fiveAt }
      : null;
  if (!resetsAt)
    return {
      week: w.pct,
      expected: null,
      left: null,
      outAt: null,
      resetsAt,
      fiveHour,
    };
  const passed = Math.min(1, Math.max(0, 1 - (resetsAt - now) / WEEK_MS));
  const expected = Math.round(passed * 100);
  if (passed < EARLY)
    return {
      week: w.pct,
      expected,
      left: null,
      outAt: null,
      resetsAt,
      fiveHour,
    };
  const projected = w.pct / passed;
  const left = Math.max(0, Math.round(100 - projected));
  // At this pace (pct per ms since the week began), 100% comes at:
  const start = resetsAt - WEEK_MS;
  const outAt =
    projected > 100 && w.pct > 0
      ? Math.round(start + (100 / w.pct) * (now - start))
      : null;
  return { week: w.pct, expected, left, outAt, resetsAt, fiveHour };
}
