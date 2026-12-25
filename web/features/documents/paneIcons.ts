import type { IconName } from "../../lib/studio/icons";
import type { DocumentPane } from "./types";

export const paneIcons: Record<DocumentPane, IconName> = {
  doc: "file-02",
  canvas: "pen-tool-02",
  files: "paperclip",
  apps: "bar-chart-square-02",
  decisions: "flag-01",
  reminders: "clock",
  people: "users-01",
  search: "search-md",
  view: "file-06",
};

export function paneLabel(pane: DocumentPane, en: boolean): string {
  switch (pane) {
    case "doc":
      return "Doc";
    case "canvas":
      return "Canvas";
    case "files":
      return en ? "Files" : "Arquivos";
    case "apps":
      return "Apps";
    case "decisions":
      return en ? "Decisions" : "Decisões";
    case "reminders":
      return en ? "Reminders" : "Lembretes";
    case "people":
      return en ? "Team" : "Equipe";
    case "search":
      return en ? "Search" : "Busca";
    case "view":
      return en ? "Beside chat" : "Ao lado";
    default: {
      const unknown: never = pane;
      return unknown;
    }
  }
}
