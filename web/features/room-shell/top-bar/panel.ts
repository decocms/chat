import { isPanelToggleKey } from "../panelViews";
import { sidePanelLauncher } from "../sidePanel";
import type { HeaderRead } from "./place.svelte";
import { pressed } from "./pressed";
import type { RoomHeaderProps } from "./types";

/**
 * Desktop: the right panel (doc, files, apps, reminders, Equipe) beside the chat. With no pane open, a card beside the
 * chat lists them all (SidePanelCard); with one open, its tabs are at the panel's top (SidePanelTabs). The bar keeps one
 * button that opens and closes the panel (Valls, side panel preview).
 */
export class HeaderPanel {
  #props: RoomHeaderProps;
  #read: HeaderRead;
  constructor(props: RoomHeaderProps, read: HeaderRead) {
    this.#props = props;
    this.#read = read;
  }
  /** The panel shut, with items: ◫ opens it where the card does not show. */
  get shut() {
    const { documentVisible, mobile } = this.#read.layout;
    return !!this.#props.hasPanel && (mobile || !documentVisible);
  }
  /** ◫ (or ⌥⌘B) opens the panel with no item picked: on a computer the column shows the launcher (Valls). */
  #toggle() {
    const { layout } = this.#props;
    if (!layout.read().documentVisible && !this.#read.layout.mobile)
      sidePanelLauncher.set(true);
    layout.toggleDocument();
  }
  open = (event: Event) => {
    if (!pressed(event, this.#props.current)) return;
    if (this.#props.onopenlist) this.#props.onopenlist();
    else this.#toggle();
  };
  key(event: KeyboardEvent, mac: boolean) {
    if (!isPanelToggleKey(event, mac)) return;
    event.preventDefault();
    this.#toggle();
  }
}
