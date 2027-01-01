import type { ScheduledItem } from "../../../shared/schedule";
import type { SlotNeedView } from "../composer/slotRows";
import { failureText } from "../snackbar/model";
import type { DeskState } from "./desk";
import { whenText } from "./times";

/** Why the last change did not happen, or "". */
export const problemText = ({ problem }: DeskState, t: T) =>
  problem ? t(failureText(problem.reason, problem.action)) : "";

type T = (pt: string, vars?: Record<string, string | number>) => string;
/** The list "Programadas" with the cancelled one (`undo`) in its old place, while it can come back. */
export function withUndo(
  items: readonly ScheduledItem[],
  undo: ScheduledItem | null,
): readonly ScheduledItem[] {
  const all = items.filter((item) => item.id !== undo?.id);
  if (!undo) return all;
  const at = all.findIndex(
    (item) =>
      item.state !== "failed" && (undo.state === "failed" || item.at > undo.at),
  );
  return at < 0
    ? [...all, undo]
    : [...all.slice(0, at), undo, ...all.slice(at)];
}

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
