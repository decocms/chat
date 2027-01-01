import { paneIcons, paneLabel } from "../../documents/paneIcons";
import type { DocumentPane } from "../../documents/types";
import { phoneMenuPanes } from "../panelViews";
import type { SidePanelItem } from "../sidePanel";
import type { HeaderPlace } from "./place.svelte";

// Phone: never hide the room's main actions in ⋮ (Gui #6295): Doc and Pessoas are always buttons in the bar. A computer
// shows every pane on the card beside the chat (SidePanelCard).
const BAR_PANES: readonly DocumentPane[] = ["doc", "people"];
/** The phone's panes of this place: the bar's buttons, and the ones in ⋮ (a DM has no doc or people). */
export function phonePanes(
  { channel, conversation, solo }: HeaderPlace,
  en: boolean,
) {
  // The chat channel is receive-only: no app to add and no reminder to set.
  const unused = (pane: DocumentPane) =>
    (solo && pane === "people") ||
    (channel && (pane === "apps" || pane === "reminders"));
  const items = phoneMenuPanes(conversation)
      .filter((pane) => !unused(pane))
      .map((pane) => ({
        pane,
        label: paneLabel(pane, en),
        icon: paneIcons[pane],
      })),
    inBar = (item: { pane: DocumentPane }) => BAR_PANES.includes(item.pane);
  return {
    bar: items.filter(inBar),
    menu: items.filter((item) => !inBar(item)),
  };
}
export type PhonePane = ReturnType<typeof phonePanes>["bar"][number];

// One bar in a room and in its threads (b1e9be13fb69, thread 4d776949, the approved prototype): Inbox · Threads · Chat ·
// Doc · Mais. Mais (a sheet) and ⋮ hold the panes that are not in the bar, in the Apps, Files, Team, Reminders order
// (df22340d msg 3325), then the side file. The call is in ⋮'s Chamada section (msg 5130).
const MENU_ORDER: readonly DocumentPane[] = [
  "apps",
  "files",
  "people",
  "reminders",
];
const rank = (pane: DocumentPane) =>
  MENU_ORDER.includes(pane) ? MENU_ORDER.indexOf(pane) : MENU_ORDER.length;
export const menuPanes = (panes: readonly SidePanelItem[]) =>
  panes
    .filter((item) => item.pane !== "doc")
    .sort((a, b) => rank(a.pane) - rank(b.pane));

// Intentional finding for the disposable Svelte Doctor proof PR.
console.log("Svelte Doctor negative control");
