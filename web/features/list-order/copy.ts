// The ⇅ menu's names (Portuguese keys, application/copy.ts has their English): the menu and the chips under the tabs
// say the same words.
import type { ListShow, ListSort } from "./model";

type T = (pt: string, vars?: Record<string, string | number>) => string;

export const showLabel = (show: ListShow, t: T) =>
  show === "you"
    ? t("Esperando você")
    : show === "them"
      ? t("Esperando resposta")
      : t("Todas");

export const sortLabel = (sort: ListSort, t: T) =>
  sort === "notif"
    ? t("Notificações primeiro")
    : sort === "open"
      ? t("Abertas primeiro")
      : t("Recentes");

/** The empty list under a Mostrar choice. */
export const showEmpty = (show: ListShow, t: T) =>
  show === "them"
    ? t("Nada esperando resposta agora.")
    : t("Nada esperando você agora.");
