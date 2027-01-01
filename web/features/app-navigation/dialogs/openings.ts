import type { NavigationDialogIntent } from "../presentation";

/** The dialogs that are open, the newest last: it is drawn over the others. */
export const openDialogs = (
  bindings: Readonly<Record<string, NavigationDialogIntent | null>>,
) =>
  Object.values(bindings)
    .filter((intent) => intent !== null)
    .sort((a, b) => a.revision - b.revision);
