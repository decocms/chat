import type { Translate } from "../../../lib/translate";

export const votesText = (n: number, t: Translate) =>
  n === 1 ? t("1 voto") : t("{n} votos", { n });
export const votersText = (label: string, t: Translate) =>
  t("Quem votou em {label}", { label });
