import { homeText } from "../../home/copy";
import { paceTone, type UsageLine } from "../usage";

export type UsageLang = "pt" | "en";

/** What the plans' usage says in one language. */
export function usageWords(lang: UsageLang) {
  const locale = lang === "en" ? "en-US" : "pt-BR";
  const text = (
    key: Parameters<typeof homeText>[1],
    vars?: Record<string, string | number>,
  ) => homeText(lang, key, vars);
  const day = (at: number) =>
    new Date(at)
      .toLocaleDateString(locale, { weekday: "long" })
      .replace("-feira", "");
  const time = (at: number) =>
    lang === "en"
      ? new Date(at).toLocaleTimeString(locale, { hour: "numeric" })
      : `${new Date(at).getHours()}h`;
  return {
    text,
    week: (n: number) => text("smartUsageOfWeek", { n }),
    expected: (n: number) => text("smartUsageExpected", { n }),
    renews: (at: number) => text("smartUsageRenews", { day: day(at) }),
    renewsAt: (at: number) =>
      text("smartUsageRenewsAt", { when: `${day(at)}, ${time(at)}` }),
    five: (client: string) => text("smartUsageFive", { client }),
    fiveUsed: (n: number) => text("smartUsageFiveUsed", { n }),
    fiveRenews: (at: number) =>
      text("smartUsageFiveRenews", {
        time: new Date(at).toLocaleTimeString(locale, {
          hour: "2-digit",
          minute: "2-digit",
        }),
      }),
    /** What the pace of the week says; `long`: on the modal's card. */
    pace({ pace }: UsageLine, long: boolean) {
      if (!pace) return text("smartUsageNoData");
      const tone = paceTone(pace);
      if (tone === "none") return text("smartUsageEarly");
      if (tone === "tight" && pace.outAt)
        return text("smartUsagePaceOut", { day: day(pace.outAt) });
      return text(long ? "smartUsagePaceLong" : "smartUsagePace", {
        n: pace.left ?? 0,
      });
    },
  };
}
export type UsageWords = ReturnType<typeof usageWords>;

/** The pace is a quiet line, not a pill: only "acaba antes" takes a colour. */
export const paceLook = ({ pace }: UsageLine) => [
  "text-xs tabular-nums",
  paceTone(pace) === "tight"
    ? "font-medium text-destructive-text"
    : "text-muted-foreground",
];
