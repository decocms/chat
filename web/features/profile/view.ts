import type { ProfileResult } from "../../../shared/schemas";
import type { ProfileCopyKey, ProfileLang } from "./copy";

const LOCALE = { en: "en-US", pt: "pt-BR" } satisfies Record<
  ProfileLang,
  string
>;
/** The words for a window of a plan's limits. */
export const windowKey = (kind: string): ProfileCopyKey =>
  kind === "five_hour" ? "fiveHour" : "sevenDay";

export const dateText = (ms: number, lang: ProfileLang) =>
  new Date(ms).toLocaleDateString(LOCALE[lang], {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
/** `at` in seconds: when a limit's window resets. */
export const whenText = (at: number, lang: ProfileLang) =>
  new Date(at * 1000).toLocaleString(LOCALE[lang], {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

/** The tokens of each of the last days, the biggest day (at least 1, to divide by) and their sum. */
export function dayTokens(profile: ProfileResult) {
  const tokens = profile.days.map((day) => day.tokens);
  return {
    tokens,
    max: Math.max(...tokens, 1),
    total: tokens.reduce((sum, day) => sum + day, 0),
  };
}

/** The plan's limits that the profile has a reading of. */
export const limitRows = ({ limits }: ProfileResult) =>
  (["five_hour", "seven_day"] as const).flatMap((key) => {
    const limit = limits?.[key];
    return limit ? [{ key, ...limit }] : [];
  });
