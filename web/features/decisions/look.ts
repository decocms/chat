import type { ChatBridge } from "../../app/chatTypes";
import type { IconName } from "../../lib/studio/icons";
import { errorText } from "../snackbar/errors";
import type { DecisionDay, DecisionKind } from "./model";

/** The panel's dates in the person's language. */
export const decisionDates = (locale: string | undefined) => ({
  clock: new Intl.DateTimeFormat(locale, {
    hour: "numeric",
    minute: "2-digit",
  }),
  date: new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
  }),
  dateWithYear: new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
  }),
});
export type DecisionDates = ReturnType<typeof decisionDates>;

export function dayLabel(
  day: DecisionDay,
  dates: DecisionDates,
  t: ChatBridge["t"],
) {
  switch (day.when) {
    case "today":
      return t("Hoje");
    case "yesterday":
      return t("Ontem");
    case "date":
      return new Date(day.start).getFullYear() === new Date().getFullYear()
        ? dates.date.format(day.start)
        : dates.dateWithYear.format(day.start);
    default: {
      const never: never = day.when;
      return never;
    }
  }
}

export type DecisionLook = { icon: IconName; label: string; tone: string };
/** Each kind's mark on the line, like a changelog's entry types. */
export function kindLook(kind: DecisionKind): DecisionLook {
  switch (kind) {
    case "decision":
      return { icon: "flag-01", label: "decidido", tone: "text-special" };
    case "approval":
      return { icon: "check", label: "aprovado", tone: "text-success" };
    default: {
      const never: never = kind;
      return never;
    }
  }
}

/** Why a delete did not work, in words; "" when nothing failed. */
export const issueText = (issue: string | undefined, t: ChatBridge["t"]) =>
  !issue
    ? ""
    : ["timeout", "unconfirmed"].includes(issue)
      ? t("Não sabemos se deu certo. Confira.")
      : // Never the server's text (snackbar/errors.ts); offline is the room's snackbar.
        t(errorText(issue, "Não deu para apagar a decisão."));
