import type { Translate } from "../../../lib/translate";
import type { DocumentPane } from "../../documents/types";

/** What a tab is, under its full title: in its tooltip and in the ⌄ menu. */
export function paneKind(pane: DocumentPane, t: Translate): string {
  switch (pane) {
    case "doc":
      return t("Documento da sala");
    case "files":
      return t("Arquivos da sala");
    case "apps":
      return t("Apps da sala");
    case "decisions":
      return t("Decisões da sala");
    case "reminders":
      return t("Lembretes da sala");
    case "people":
      return t("Pessoas e agents da sala");
    case "search":
      return t("Busca na sala");
    case "view":
      return t("Arquivo ao lado do chat");
    default: {
      const unknown: never = pane;
      return unknown;
    }
  }
}
