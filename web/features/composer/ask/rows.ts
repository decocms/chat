import type { Translate } from "../../../lib/translate";
import type { Message } from "../../../../shared/room";
import type { Choices } from "../../chat-interactive/eligibility";
import { permissionParts } from "../../chat-interactive/permissionInput";
import { alwaysLabel, askView, type ApproveRuleKey } from "../asks";

/** A row of the list. `at` is the option's index in `choices.options`. */
export type AskRow =
  { kind: "option"; at: number } | { kind: "always" } | { kind: "type" };
const TYPE: AskRow = { kind: "type" };
/** The rows, in order: the options, "Aprovar sempre para <host>" right after Aprovar when a rule can be made (an option
 *  like the others: a click or its number), and "Outra coisa…" last. */
export function askRows(
  choices: Choices | undefined,
  rule: ApproveRuleKey | null,
): AskRow[] {
  const options = choices?.options ?? [];
  const list: AskRow[] = options.map((_, at) => ({ kind: "option", at }));
  const approve = options.indexOf("Aprovar");
  if (rule && !choices?.multi && approve >= 0)
    list.splice(approve + 1, 0, { kind: "always" });
  return [...list, TYPE];
}
/** The options of a permission or a plan come from the hook in Portuguese ("Aprovar", "Negar"); the answer stays. */
export const optionLabel = (option: string, t: Translate) =>
  option === "Aprovar"
    ? t("Aprovar")
    : option === "Negar"
      ? t("Negar")
      : option;
export function rowLabel(
  row: AskRow,
  choices: Choices | undefined,
  rule: ApproveRuleKey | null,
  t: Translate,
) {
  if (row.kind === "option")
    return optionLabel(choices?.options[row.at] ?? "", t);
  if (row.kind === "always" && rule) return alwaysLabel(rule, t);
  return t("Outra coisa…");
}
/** A question's name on its tab and in "Revisar". */
export function tabName(ask: Message, t: Translate) {
  const { header, kind } = askView(ask);
  return (
    header ||
    (kind === "plan"
      ? t("Plano")
      : kind === "permission"
        ? t("Permissão")
        : t("Pergunta"))
  );
}
/** A permission's body: what it does, and its input read as a command or fields (an empty one draws no box). */
export const askParts = (view: ReturnType<typeof askView>) =>
  view.kind === "permission"
    ? permissionParts(view.body, view.header)
    : { about: view.body, input: { kind: "none" as const } };
