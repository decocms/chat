import type { ScheduledItem } from "../../../shared/schedule";
import type { SlotNeedView } from "../composer/slotRows";
import { whenText } from "./times";

type T = (pt: string, vars?: Record<string, string | number>) => string;
/** The composer's slot row of your scheduled messages: "Cancelada · Desfazer" for a moment, else the ones that were not
 *  sent, else how many wait and the next time. `items` as scheduledHere orders them. */
export function scheduledNeed(
  items: readonly ScheduledItem[],
  undo: ScheduledItem | null,
  now: number,
  locale: string,
  t: T,
  run: { undo: () => void; open: () => void },
): SlotNeedView | null {
  if (undo)
    return {
      id: "scheduled-undo",
      kind: "scheduled",
      icon: "trash-01",
      title: t("Cancelada"),
      detail: undo.text,
      about: undo.id,
      actions: [{ key: "undo", label: t("Desfazer"), run: run.undo }],
    };
  const failed = items.filter((item) => item.state === "failed"),
    [first] = failed.length ? failed : items;
  if (!first) return null;
  const n = failed.length || items.length;
  return {
    id: "scheduled",
    kind: "scheduled",
    icon: failed.length ? "alert-circle" : "clock",
    ...(failed.length ? { tone: "failed" as const } : {}),
    title: failed.length
      ? n === 1
        ? t("1 não enviada")
        : t("{n} não enviadas", { n })
      : n === 1
        ? t("1 programada")
        : t("{n} programadas", { n }),
    detail: failed.length
      ? first.text
      : t(n === 1 ? "Envia {when}" : "Próxima: {when}", {
          when: whenText(first.at, now, locale, t),
        }),
    actions: [{ key: "list", label: t("Ver"), run: run.open }],
  };
}
