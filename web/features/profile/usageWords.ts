import type { UsageMeter } from "../agents/model";
import { outWhen } from "../agents/planPace";
import { profileText, type ProfileLang } from "./copy";

export const meterLabel = (lang: ProfileLang, key: UsageMeter["key"]) =>
  profileText(lang, key === "five_hour" ? "agentUsage5h" : "agentUsageWeek");

/** "Semana · renova ter. 08:00". */
export const meterLine = (lang: ProfileLang, { key, resets }: UsageMeter) =>
  meterLabel(lang, key) +
  (resets ? ` · ${profileText(lang, "resets", { when: resets })}` : "");

export const paceTitle = (lang: ProfileLang, { pace }: UsageMeter) =>
  pace
    ? profileText(lang, "agentPace", { pace: String(Math.round(pace.pace)) })
    : undefined;

/** A meter's bar for a screen reader: its name, its percent and how much of its window has passed. */
export const barLabel = (lang: ProfileLang, meter: UsageMeter) =>
  [`${meterLabel(lang, meter.key)} ${meter.pct}%`, paceTitle(lang, meter)]
    .filter(Boolean)
    .join(". ");

/** The conclusion of a meter's projection, in one sentence. */
export function paceText(
  lang: ProfileLang,
  key: UsageMeter["key"],
  pace: NonNullable<UsageMeter["pace"]>,
) {
  if (pace.state === "left")
    return profileText(lang, "agentPaceLeft", { left: String(pace.left) });
  if (pace.state === "out")
    return profileText(lang, "agentPaceOut", {
      when: outWhen(key, pace.out, lang),
    });
  return profileText(lang, "agentPaceOn");
}
