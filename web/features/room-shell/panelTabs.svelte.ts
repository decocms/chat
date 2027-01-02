import type { DocumentPane } from "../documents/types";

/** The right panel's tabs, for every room of this tab of the browser (not saved): rooms open the same way. */
class PanelTabs {
  /** The chips you opened, oldest first. */
  opened = $state.raw<readonly DocumentPane[]>([]);
  /**
   * Asked for the launcher (`SidePanelLauncher`): ⌥⌘B opened the panel with no tab (the last tab's × closes the panel
   * instead). It shows only with no tab open (`launcherShows`), until a pick, another pane (a link, the search) or the
   * panel closes.
   */
  launcher = $state.raw(false);
}
export const panelTabs = new PanelTabs();
