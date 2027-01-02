import type { RoomLayoutProps } from "../../room-layout/types";
import type { OpenedRoom } from "./openRoom";

/** What the room's layout says. */
export function layoutLabels({
  services: { language, t },
}: OpenedRoom): RoomLayoutProps["labels"] {
  const en = language === "en";
  return {
    documentWidth: en ? "Document width" : "Largura do documento",
    closeDocument: en ? "Close document" : "Fechar documento",
    closeSidebar: en ? "Close sidebar" : "Fechar menu",
    threads: "Threads",
    closeSheet: t("Fechar"),
    historyUnconfirmed: t("Não deu para mudar de página."),
    historyRetry: t("Tentar de novo"),
    animationUnavailable: t("Não deu para abrir a sala."),
    reload: t("Recarregar"),
  };
}
