import type { Epic } from "../../../../shared/room";
import { paneLabel } from "../paneIcons";
import type { DocumentPane } from "../types";

export type PaneItem = { id: DocumentPane; label: string };
const PANES = ["doc", "files", "apps", "reminders", "people"] as const;
/** The panes to show: `only` these in this order (the phone's bottom-bar tab), or all but what the host offers elsewhere.
 *  An open file is a tab with its own name, like in an editor, not "Beside chat" (Valls). */
export function paneItems(
  en: boolean,
  {
    only,
    exclude,
    sideFileName,
  }: {
    only?: readonly DocumentPane[];
    exclude?: readonly DocumentPane[];
    sideFileName?: string;
  },
): PaneItem[] {
  const all: PaneItem[] = PANES.map((id) => ({ id, label: paneLabel(id, en) }));
  if (sideFileName) all.push({ id: "view", label: sideFileName });
  return only
    ? only.flatMap((id) => all.filter((item) => item.id === id))
    : all.filter((item) => !exclude?.includes(item.id));
}
/** "2/5" of the thread's tasks. */
export const tasksDone = (epic: Epic | undefined) =>
  epic?.tasks.length
    ? `${epic.tasks.filter((task) => task.done).length}/${epic.tasks.length}`
    : "";
/** The doc's first heading, without its marks. */
export const headingOf = (text: string) =>
  text
    .match(/^#\s+(.+)$/m)?.[1]
    ?.replace(/[*_`]/g, "")
    .trim();
