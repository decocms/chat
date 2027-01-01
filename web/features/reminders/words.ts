import type { PanelBridge, Reminder } from "../../app/panels";
import { errorText } from "../snackbar/errors";
import type { ReminderIssue } from "./session";

/** What a reminder's problem says; "" when there is none. */
export function issueText(
  t: PanelBridge["t"],
  issue: ReminderIssue | null | undefined,
  action = "Não deu para salvar o lembrete.",
): string {
  if (!issue) return "";
  if (issue.detail === "upload-in-progress")
    return t("Ainda salvando. Aguarde um pouco.");
  if (issue.detail === "reminder-processing-unconfirmed")
    return t("Ainda sem confirmação.");
  if (issue.kind === "unconfirmed" || issue.detail === "timeout")
    return t("Não sabemos se deu certo. Confira.");
  // Never the server's text (snackbar/errors.ts): a known code's line, else the action's.
  return t(errorText(issue.detail, action));
}

/** Its file's name, or its text when it has no file. */
export const reminderLabel = (reminder: Reminder) =>
  reminder.name ? `${reminder.name}.md` : reminder.text;

/** " · próximo seg., 9 de mar., 08:00", or "" when it does not run. */
export function nextText(
  { t, locale }: Pick<PanelBridge, "t" | "locale">,
  { enabled, next_at }: Reminder,
): string {
  if (!enabled || !next_at) return "";
  const when = new Date(next_at).toLocaleString(locale || "pt-BR", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  return ` · ${t("próximo {when}", { when })}`;
}

export const ownerText = (
  { t, name }: Pick<PanelBridge, "t" | "name">,
  { owner }: Reminder,
) => t("de {who}", { who: name(owner) });
