import { tick, untrack } from "svelte";
import { BAR_GUARD_MS } from "./model";
import { focusButton, focusLost, heldButton } from "./rowFocus";

/** The row at the top of a conversation, and of a room's threads list, goes when another list or a pane opens, and comes
 *  back: what had the focus keeps it, and the tap that brought the row back does not press it. Made while the component
 *  starts (it has effects). */
export class RowTurns {
  /** What opens the search. */
  search = $state.raw<HTMLElement | null>(null);
  #current: () => boolean;
  #from: string;
  #quietUntil = 0;
  #held: string | null = null;
  constructor(here: () => string, current: () => boolean) {
    this.#current = current;
    this.#from = untrack(here);
    // Before the row or the bar goes: what had the focus in it has it in the other one after.
    $effect.pre(() => {
      void here();
      this.#held = heldButton();
    });
    $effect(() => this.#turn(here()));
  }
  #turn(here: string) {
    const was = this.#from,
      held = this.#held;
    this.#from = here;
    if (was === here) return;
    if (here === "chat" || here === "threads")
      this.#quietUntil = performance.now() + BAR_GUARD_MS;
    // However the search closed, the focus that it had goes to what opens it again: the next Tab starts there.
    void tick().then(() => {
      if (!this.#current() || !focusLost()) return;
      if (was === "search" && this.search)
        this.search.focus({ preventScroll: true });
      else if (held) focusButton(held);
    });
  }
  press = (run: () => void) => () => {
    if (this.#current() && performance.now() >= this.#quietUntil) run();
  };
}
