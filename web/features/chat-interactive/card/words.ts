import type { Translate } from "../../../lib/translate";

export const appMetaText = (who: string, t: Translate) =>
  t("App · {who}", { who });
