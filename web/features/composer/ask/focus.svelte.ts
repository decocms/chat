import { tick } from "svelte";
import { MOBILE_QUERY } from "../../../lib/breakpoints";

/** The focus in the open request: one option has it at a time, and it never leaves a field where you type. */
export class AskFocus {
  /** The card. */
  root = $state.raw<HTMLElement | null>(null);
  /** The option that Tab reaches, and that Enter picks. */
  #at = $state(0);
  get at() {
    return this.#at;
  }
  /** It has the focus now, or you picked it. */
  hold(index: number) {
    this.#at = index;
  }
  get slot() {
    return this.root?.closest<HTMLElement>("[data-composer-slot]");
  }
  /** Nothing else of the page has the focus. */
  get #free() {
    if (!this.root?.isConnected) return false;
    const focused = document.activeElement;
    return (
      !focused ||
      focused === document.body ||
      !!this.slot?.contains(focused) ||
      !!focused.closest("[data-composer]")
    );
  }
  async #to(selector: string) {
    await tick();
    if (this.#free) this.root?.querySelector<HTMLElement>(selector)?.focus();
  }
  option(index: number, count: number) {
    this.#at = Math.max(0, Math.min(index, count - 1));
    return this.#to(`[data-ask-option="${this.at}"]`);
  }
  sendAll() {
    return this.#to("[data-ask-send-all]");
  }
  /** You opened it: on a computer the options take the focus (not on a touch screen: no ring, no keyboard). */
  start(count: number) {
    if (
      !window.matchMedia?.("(pointer: coarse)").matches &&
      !window.matchMedia?.(MOBILE_QUERY).matches
    )
      void this.option(0, count);
  }
}
