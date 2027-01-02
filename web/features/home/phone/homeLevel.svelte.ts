import { createSheetBack } from "../../phone-bar/sheetBack";
import { Quiet } from "../../phone-bar/quiet";
import type { NewMessageState } from "../../app-navigation/message/newMessage.svelte";

/** The drawer of the home's bar: what belongs to the list on screen, or "Nova conversa". It has one entry in the history,
 *  so the system's Back closes it. Made while the component starts (it has effects). */
export class HomeLevel {
  /** It stays drawn while the drawer slides shut. */
  shown = $state.raw<"page" | "new">("page");
  #page: { open: boolean };
  #message: NewMessageState;
  #quiet = new Quiet();
  guard = this.#quiet.guard;
  constructor(page: { open: boolean }, message: NewMessageState) {
    this.#page = page;
    this.#message = message;
    $effect.pre(() => {
      if (!this.open) return;
      this.shown = page.open ? "page" : "new";
      this.#quiet.start();
    });
    $effect(() => {
      const back = createSheetBack(this.close);
      $effect(() => back.sync(this.open));
      return back.dispose;
    });
  }
  get open() {
    return this.#page.open || this.#message.open;
  }
  start = () => {
    this.#message.open = true;
    this.#page.open = false;
  };
  back = () => {
    this.#page.open = true;
    this.#message.close();
  };
  close = () => {
    this.#page.open = false;
    this.#message.close();
  };
  /** Closes the drawer, then `run`: a page that opens waits for the drawer's entry (sheetBack.ts). */
  leave(run: () => void) {
    this.close();
    run();
  }
  /** The drawer was dragged shut, its scrim was pressed, or Escape. */
  asked = (open: boolean) => {
    if (!open) this.close();
  };
}
