import type { ChatBridge } from "../../app/chatTypes";
import type { Choices } from "./model";

// The interactive messages' texts that have a value in them.
type Translate = ChatBridge["t"];

export const appMetaText = (who: string, t: Translate) =>
  t("App · {who}", { who });
export const votesText = (n: number, t: Translate) =>
  n === 1 ? t("1 voto") : t("{n} votos", { n });
export const votersText = (label: string, t: Translate) =>
  t("Quem votou em {label}", { label });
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
