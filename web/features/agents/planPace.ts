import type { UsageWindow } from "../../../shared/subscriptionUsage";

const HOUR = 3600_000;
/** Usage older than this reads as stale: the agent's card dims it, and it gets no projection. */
export const USAGE_STALE = HOUR;
/** Each window's length (the report has only its kind), how long it runs before a projection means something, and the
 *  step its end time is rounded to: the percent arrives rounded, so a minute would be false precision. */
const WINDOW = {
  five_hour: { length: 5 * HOUR, first: HOUR, step: HOUR / 6 },
  seven_day: { length: 7 * 24 * HOUR, first: 24 * HOUR, step: HOUR },
};

/** `pace`: the share of the window that had passed when the usage was read (0-100). `end`: the percent used at the
 *  reset if it goes on like this (used / pace). Then the conclusion: `left` percent over, on pace, or `out` of plan
 *  at about that time (epoch ms). */
export type PlanPace = { pace: number; end: number } & (
  | { state: "left"; left: number }
  | { state: "on" }
  | { state: "out"; out: number }
);

/** The pace and the projection of one window, read at `at` (epoch ms). Null = no projection: the window just started,
 *  the reading is old (or from a clock that is ahead), the window reset after it, the reset is unknown, or the plan
 *  is already used up. */
export function planPace(
  key: keyof typeof WINDOW,
  { pct, resets_at }: UsageWindow,
  at: number,
  now: number,
): PlanPace | null {
  const { length, first, step } = WINDOW[key];
  const reset = resets_at * 1000;
  const passed = at - (reset - length);
  if (!resets_at || reset <= now || passed < first || passed >= length)
    return null;
  if (Math.abs(now - at) > USAGE_STALE || pct >= 100) return null;
  const pace = (passed / length) * 100;
  const end = (pct / pace) * 100;
  // Five points of margin: more than the rounded percent can move `end` (half a point is 3.5 at 1 day of 7).
  if (end > 105) {
    const out = reset - length + (passed * 100) / pct;
    if (out <= now) return null;
    // The nearest step, but never a time that already passed.
    const near = Math.round(out / step) * step;
    return { pace, end, state: "out", out: near > now ? near : near + step };
  }
  if (end >= 95) return { pace, end, state: "on" };
  // Before half of the window, half a point of usage moves this by more than 1: steps of 5.
  const by = pace < 50 ? 5 : 1;
  return { pace, end, state: "left", left: Math.round((100 - end) / by) * by };
}

/** When the plan runs out, as the sentence says it: "quinta às 15h", "Thursday at 3 PM"; in the 5 hours, only the
 *  time. */
export function outWhen(
  key: keyof typeof WINDOW,
  out: number,
  lang: "pt" | "en",
): string {
  const date = new Date(out);
  const [h, m] = [date.getHours(), date.getMinutes()];
  const time =
    lang === "pt"
      ? `${h < 2 ? "à" : "às"} ${h}h${m ? String(m).padStart(2, "0") : ""}`
      : `at ${date.toLocaleTimeString("en-US", { hour: "numeric", ...(m ? { minute: "2-digit" } : {}) })}`;
  if (key === "five_hour") return time;
  const day = date.toLocaleDateString(lang === "pt" ? "pt-BR" : "en-US", {
    weekday: "long",
  });
  return `${day.replace("-feira", "")} ${time}`;
}
