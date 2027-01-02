import { untrack } from "svelte";
import { isThreadsBoxShortcut, threadsBox } from "../../room-layout/threadsBox";
import { toggleThreadsKeepingFocus } from "../../room-layout/threadsFocus";
import type { ShellPlace } from "./place.svelte";
import type { Welcome } from "./welcome.svelte";

/**
 * The Inbox's list (or a DM's) as a box beside the page, on a computer: the page lays itself over the list's column too,
 * so its top bar runs over the box (RoomLayoutFrame `data-list-space`; Pamela, deco.chat thread a2bc8406, mock
 * "sidebar-box"). Not in the welcome's first run, while the list slides in.
 *
 * ◫ closes the box and gives its place to the page; the top bar's ◫ (RoomHeader) opens it again. A page with no top bar
 * (the Inbox did not open) keeps the list.
 */
export class ListBox {
  #place: ShellPlace;
  #welcome: Welcome;
  #phone: () => boolean;
  #shut: () => boolean;
  constructor(
    place: ShellPlace,
    welcome: Welcome,
    phone: () => boolean,
    /** You closed it, and the page has the bar that opens it again. */
    shut: () => boolean,
  ) {
    this.#place = place;
    this.#welcome = welcome;
    this.#phone = phone;
    this.#shut = shut;
    // A room may have changed the choice since.
    $effect(() => {
      if (this.beside) untrack(threadsBox.sync);
    });
  }
  readonly beside = $derived.by(
    () =>
      !this.#phone() &&
      !this.#place.settings &&
      (this.#place.homeInbox || this.#place.dmRoute) &&
      this.#welcome.reveal === "all" &&
      !this.#welcome.holdsPage,
  );
  readonly closed = $derived.by(() => this.beside && this.#shut());
  toggle = () => toggleThreadsKeepingFocus(threadsBox.toggle);
  key = (event: KeyboardEvent) => {
    if (!this.beside || event.defaultPrevented || !isThreadsBoxShortcut(event))
      return;
    event.preventDefault();
    this.toggle();
  };
}
