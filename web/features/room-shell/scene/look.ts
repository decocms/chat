import type { DocumentPane } from "../../documents/types";

/** How each pane that stays in the page stands while it is the open one. */
export const PANE_CLASS = {
  doc: "flex h-full min-h-0 flex-col",
  view: "flex h-full min-h-0 flex-col",
  files: "h-full min-h-0 overflow-auto",
  apps: "flex h-full min-h-0 flex-col overflow-auto",
  reminders: "min-h-0",
} as const satisfies Partial<Record<DocumentPane, string>>;
/** The name of each view that loads its code late (DeferredViewStatus), in both languages. */
export const VIEW_LABEL = {
  decisions: { en: "Decisions", pt: "Decisões" },
  side: { en: "File", pt: "Arquivo" },
  viewer: { en: "File", pt: "Arquivo" },
  files: { en: "Files", pt: "Arquivos" },
  apps: { en: "Apps", pt: "Apps" },
  reminders: { en: "Reminders", pt: "Lembretes" },
} as const;
