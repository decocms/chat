import { tick, untrack } from "svelte";
import { BAR_GUARD_MS } from "./model";
import { closedByKey, focusButton, focusLost, heldButton } from "./rowFocus";

/** The row at the top of a conversation goes when a list or a pane opens, and comes back: what had the focus keeps it, and
 *  the tap that brought the row back does not press it. Made while the component starts (it has effects). */
export class RowTurns {
  /** What opens the search. */
  search = $state.raw<HTMLElement | null>(null);
  #current: () => boolean;
  #from: string;
  #byKey = false;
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
    if (here === "chat") this.#quietUntil = performance.now() + BAR_GUARD_MS;
    // Closed with the keyboard, the search leaves the focus on what opens it again.
    const toSearch = here === "chat" && was === "search" && this.#byKey;
    if (toSearch) this.#byKey = false;
    void tick().then(() => {
      if (!this.#current()) return;
      if (toSearch) this.search?.focus({ preventScroll: true });
      else if (held && focusLost()) focusButton(held);
    });
  }
  noteKey = (event: KeyboardEvent) => {
    this.#byKey = closedByKey(event);
  };
  notePointer = () => {
    this.#byKey = false;
  };
  press = (run: () => void) => () => {
    if (this.#current() && performance.now() >= this.#quietUntil) run();
  };
}
