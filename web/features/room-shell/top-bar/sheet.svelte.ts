import { paneLabel } from "../../documents/paneIcons";
import type { HeaderPlace, HeaderRead } from "./place.svelte";
import type { Translate } from "./types";

/** A phone: what is open in the chat's place, which the bar names. */
export class HeaderSheet {
  /** What opens the search: the focus goes back to it. */
  searchButton = $state.raw<HTMLElement | null>(null);
  #place: HeaderPlace;
  #read: HeaderRead;
  #words: { t: Translate; readonly en: boolean };
  constructor(
    place: HeaderPlace,
    read: HeaderRead,
    words: { t: Translate; readonly en: boolean },
  ) {
    this.#place = place;
    this.#read = read;
    this.#words = words;
  }
  /** Phone, a pane open in the sheet (Gimenes #6117): the bar says which pane, with the room under it, and ← goes back
   *  to the chat. There is no strip under the bar: the ⋮ switches panes. */
  get pane() {
    const { mobile, pane, sheet } = this.#read.layout;
    return mobile && sheet === "doc" ? pane : null;
  }
  /** Phone: the search is the top bar itself (Gimenes, option A "filtros sobem"): ← closes it, and the field takes the
   *  place of the title and the buttons. The pane under it lists the threads and the messages (RoomSearch). */
  get searching() {
    return this.pane === "search";
  }
  /** Opened over the threads list: closing it shows the list again, so Threads stays the bar's open item. */
  get searchingThreads() {
    return this.searching && this.#read.layout.overThreads;
  }
  get threads() {
    return this.#read.layout.sheet === "side";
  }
  /** The main chat's threads list is the room's page on a phone (`?threads=1`, Gui a7a426c0): Chat swaps it for the main
   *  chat in place, and ← leaves the room. The bar's Threads in a thread goes there too (Gimenes, msg 12268), so Chat is
   *  always the main chat from the list. */
  get threadsPage() {
    return this.threads && this.#place.main;
  }
  /** Phone, the threads panel or a pane open (Gimenes, df22340d msg 3364): the bar names it, with the room under it, and
   *  ← goes back to the chat. */
  get title() {
    const { pane } = this,
      { en, t } = this.#words;
    if (pane) return paneLabel(pane, en);
    return this.#place.mobile && this.threads ? t("Threads") : null;
  }
  /** ← closes what is open, and does not leave the thread. */
  get closes() {
    return !!this.title && !this.threadsPage;
  }
}
