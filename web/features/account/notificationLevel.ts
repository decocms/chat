import type { NotificationLevel } from "../../../shared/schemas";
import type { Translate } from "../../lib/translate";

export const levelOptions = (t: Translate) => [
  { value: "mentions", label: t("Só menções") },
  { value: "activity", label: t("Atividade") },
  { value: "verbose", label: t("Detalhado") },
];

export function levelDescription(level: NotificationLevel, t: Translate) {
  if (level === "activity")
    return t("Também avisa sobre atividade nas threads que você acompanha.");
  if (level === "verbose")
    return t("Inclui a atividade e os avisos de threads paradas ou fechadas.");
  return t("Menções, respostas e avisos dirigidos a você.");
}
