import {
  threadsFocusMoving,
  toggleThreadsKeepingFocus,
} from "../../room-layout/threadsFocus";
import type { RoomLayoutController } from "../../room-layout/types";
import type { HeaderPlace, HeaderRead } from "./place.svelte";

const peekField = () =>
  document.querySelector<HTMLElement>(
    "[data-threads-peek] [data-list-top-bar] input",
  );
/** ◧ with the threads box closed: it shows the box over the chat, or pins it open again. */
export class ThreadsToggle {
  /** A tap on ◧ shows the bar over the chat; a click pins it (A). The pointer's kind comes with pointerdown. */
  #touch = false;
  #layout: RoomLayoutController;
  #place: HeaderPlace;
  #read: HeaderRead;
  constructor(
    layout: RoomLayoutController,
    place: HeaderPlace,
    read: HeaderRead,
  ) {
    this.#layout = layout;
    this.#place = place;
    this.#read = read;
  }
  get peeking() {
    return this.#read.layout.sidebarPeek;
  }
  press = (event: PointerEvent) => {
    this.#touch = event.pointerType === "touch";
  };
  /** A pointer that rests on ◧ or on the room's name. */
  enter = (event: PointerEvent) => {
    if (this.#place.barClosed && event.pointerType !== "touch")
      this.#layout.peekSidebar();
  };
  leave = (event: PointerEvent) => {
    if (this.#place.barClosed && event.pointerType !== "touch")
      this.#layout.unpeekSidebar();
  };
  toggle() {
    if (!this.#place.barClosed || !this.#touch)
      return toggleThreadsKeepingFocus(() => this.#layout.toggleSidebar());
    if (this.peeking) this.#layout.unpeekSidebar("now");
    else this.#layout.peekSidebar("now");
  }
  /** The keyboard's focus shows the bar (not a click's). */
  focus = ({ currentTarget }: FocusEvent) => {
    if (!this.#place.barClosed || threadsFocusMoving()) return;
    if ((currentTarget as HTMLElement).matches(":focus-visible"))
      this.#layout.peekSidebar("now");
  };
  keydown = (event: KeyboardEvent) => {
    if (!this.peeking) return;
    if (event.key === "Escape") {
      event.preventDefault();
      this.#layout.unpeekSidebar("now");
    } else if (event.key === "Tab" && !event.shiftKey) {
      // Into the bar, on its search: it is drawn before the top bar.
      const field = peekField();
      if (!field) return;
      event.preventDefault();
      field.focus();
    }
  };
  blur = ({ currentTarget, relatedTarget: next }: FocusEvent) => {
    if (!this.peeking) return;
    if (next instanceof Element && next.closest("[data-threads-peek]")) return;
    if (!(currentTarget as HTMLElement).matches(":hover"))
      this.#layout.unpeekSidebar("now");
  };
}
