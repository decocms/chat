/** Decisões opens inside the Doc pane, as in the desktop app (decocms/chat-desktop #156): the doc bar's ⋯ draws the
 *  room's decision log in place of the doc, and ← goes back to the doc. A pane request for "decisions" (an old link or
 *  a caller) opens the Doc with the log shown. One room at a time per tab, like the doc versions. */
import { createCell } from "../../lib/cell.svelte";
export const docDecisionsOpen = createCell(false);
