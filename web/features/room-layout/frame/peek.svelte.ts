import { tick } from "svelte";
import { isThreadsBoxShortcut } from "../threadsBox";
import {
  focusThreadsControl,
  toggleThreadsKeepingFocus,
} from "../threadsFocus";
import type { RoomLayoutController } from "../types";
import type { Arrangement } from "./arrange";

type Given = {
  now(): Arrangement;
  /** The room can act. */
  active(): boolean;
  /** The room's own node: its ◧ is in it. */
  root(): HTMLElement | null;
};
const WRITES =
  "input, textarea, select, [contenteditable=true], [contenteditable=''], [role=dialog]";
/** "/" with nothing held, outside a field and a dialog. */
const plainSlash = ({ key, metaKey, ctrlKey, altKey, target }: KeyboardEvent) =>
  key === "/" &&
  !metaKey &&
  !ctrlKey &&
  !altKey &&
  !(target instanceof Element && target.closest(WRITES));
/** A computer's threads box while it is closed: what shows it over the chat, and what takes it away. */
export class ThreadsPeek {
  box = $state.raw<HTMLElement | null>(null);
  #owner: RoomLayoutController;
  #given: Given;
  constructor(owner: RoomLayoutController, given: Given) {
    this.#owner = owner;
    this.#given = given;
  }
  #toggle() {
    return (
      this.#given.root()?.querySelector<HTMLElement>("[data-threads-toggle]") ??
      null
    );
  }
  /** ⌘\ (Ctrl+\) closes the bar or pins it open again; with the bar closed, "/" opens it on its search (the search's
   *  own "/", ListTopBar, skips a field that is not drawn). */
  keys = (event: KeyboardEvent) => {
    const now = this.#given.now(),
      owner = this.#owner;
    if (event.defaultPrevented || !now.threadsBar || !this.#given.active())
      return;
    if (isThreadsBoxShortcut(event)) {
      event.preventDefault();
      toggleThreadsKeepingFocus(() => owner.toggleSidebar());
      return;
    }
    if (!now.closedBar || !plainSlash(event)) return;
    event.preventDefault();
    owner.peekSidebar("now");
    void tick().then(() =>
      this.box
        ?.querySelector<HTMLInputElement>("[data-list-top-bar] input")
        ?.focus(),
    );
  };
  /** A tap or a click away from the peek (and from ◧, which has its own) closes it. */
  away = ({ target }: PointerEvent) => this.#leftFor(target);
  /** The keyboard left the peek (Tab past its end, a click elsewhere): it closes. Back to ◧ keeps it. */
  focusLeft = ({ relatedTarget }: FocusEvent) => this.#leftFor(relatedTarget);
  #leftFor(target: EventTarget | null) {
    if (!this.#given.now().peeking || !(target instanceof Node)) return;
    if (this.box?.contains(target) || this.#toggle()?.contains(target)) return;
    this.#owner.unpeekSidebar("now");
  }
  escape = (event: KeyboardEvent) => {
    if (!this.#given.now().peeking) return;
    if (event.key !== "Escape" || event.defaultPrevented) return;
    event.preventDefault();
    this.#owner.unpeekSidebar("now");
    focusThreadsControl(this.#toggle());
  };
  /** The pointer came over the box. */
  over = () => {
    if (this.#given.now().closedBar) this.#owner.peekSidebar();
  };
  /** The pointer left the box. */
  out = (event: PointerEvent) => {
    if (this.#given.now().closedBar && event.pointerType !== "touch")
      this.#owner.unpeekSidebar();
  };
  /** The pointer came to the chat's left edge. */
  overEdge = (event: PointerEvent) => {
    if (event.pointerType !== "touch") this.#owner.peekSidebar();
  };
  outEdge = () => this.#owner.unpeekSidebar();
}
