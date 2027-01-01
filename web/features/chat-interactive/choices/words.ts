import type { Translate } from "../../../lib/translate";
import type { Choices } from "../eligibility";

// The texts of an agent's question that have a value in them.
export const waitingForText = (who: string, t: Translate) =>
  t("esperando {who}", { who });
export const permissionAnswerText = (
  approved: boolean,
  who: string,
  t: Translate,
) =>
  approved
    ? "✓ " + t("Aprovado por {who}", { who })
    : "✕ " + t("Negado por {who}", { who });
/** Why a question that nobody answered here takes no answer now. */
export const closedText = (choices: Choices, t: Translate) =>
  choices.dismissed ? t("Fechado sem resposta") : t("foi pro terminal");
