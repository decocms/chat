import type { DocumentPane } from "../../documents/types";
import type { RoomHeaderProps } from "./types";
import { pressed } from "./pressed";
import type { HeaderSheet } from "./sheet.svelte";

/** The phone's foot bar: each item switches the screen, and first closes what is open over the chat. */
export class FootBar {
  /** Mais is open. */
  more = $state(false);
  #props: RoomHeaderProps;
  #sheet: HeaderSheet;
  constructor(props: RoomHeaderProps, sheet: HeaderSheet) {
    this.#props = props;
    this.#sheet = sheet;
  }
  /** `act`, if the press counts. */
  #on = (act: () => void) => (event: Event) => {
    if (pressed(event, this.#props.current)) act();
  };
  /** The bar's Inbox goes to the Inbox itself, wherever you came from; ← in the top bar is the history's back. */
  #openInbox = () => this.#props.presentation.oninbox?.();
  inbox = this.#on(() => {
    const { layout } = this.#props,
      { pane, threads, threadsPage } = this.#sheet;
    // A pane's own entry closes first, so Back from the Inbox comes to the conversation.
    if ((pane || threads) && !threadsPage) {
      layout.closeSheet();
      if (layout.deferNavigation(this.#openInbox)) return;
    }
    this.#openInbox();
  });
  threads = this.#on(() => {
    if (this.#sheet.searchingThreads) this.#props.layout.closeSheet();
    else if (!this.#sheet.threads) this.#props.header.onopenside();
  });
  chat = this.#on(() => {
    const { header, layout } = this.#props,
      { pane, searchingThreads, threads } = this.#sheet;
    if (searchingThreads) {
      // The search's own entry closes first; the chat then takes the list's place.
      const toChat = () => header.onopenside(false);
      layout.closeSheet();
      if (!layout.deferNavigation(toChat)) toChat();
    } else if (threads) header.onopenside(false);
    else if (pane) layout.closeSheet();
  });
  doc = this.#on(() => this.#props.onPane?.("doc"));
  /** A pane from Mais, which closes. */
  show = (pane: DocumentPane) =>
    this.#on(() => {
      this.more = false;
      this.#props.onPane?.(pane);
    });
  openMore = this.#on(() => {
    this.more = true;
  });
}
