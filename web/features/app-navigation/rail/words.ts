import type { RoomRow } from "../../../../shared/state/select";
import { createApplicationCopy } from "../../application/copy";
import type { HomeLanguage } from "../../home/copy";
import { badgeLabel } from "../../waits/badge";

/** A DM's name with what its red number says: "Ana · 2 não lidas". */
export const dmLabel = (
  name: string,
  row: Pick<RoomRow, "red" | "newCount">,
  lang: HomeLanguage,
) =>
  [
    name,
    badgeLabel(
      { count: row.red, unread: row.newCount },
      createApplicationCopy(lang),
    ),
  ]
    .filter(Boolean)
    .join(" · ");

/** The "+N" of a folder, or of the rooms outside folders (`others`), in words. */
export function quietLabel(count: number, others: boolean, lang: HomeLanguage) {
  const t = createApplicationCopy(lang);
  if (others) return t("Outras salas ({n})", { n: count });
  return t(count === 1 ? "{n} sala sem atividade" : "{n} salas sem atividade", {
    n: count,
  });
}
