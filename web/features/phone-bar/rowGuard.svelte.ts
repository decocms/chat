import { BAR_GUARD_MS } from "./model";

/** The bar is at the same place on every page of a room, and at the foot of its drawer: the second tap of the finger that
 *  closed a pane, the drawer or the composer is not a press on the bar that comes. Made while the component starts (it
 *  has an effect). */
export class RowGuard {
  #current: () => boolean;
  #quietUntil = 0;
  /** `turns`: what is on screen, with another name when another row takes the place. The layout says more than that, and a
   *  press that comes after the rest of it is a press. */
  constructor(turns: () => string, current: () => boolean) {
    this.#current = current;
    let was: string | null = null;
    $effect.pre(() => {
      const now = turns();
      // A page that opens takes a press at once.
      if (was !== null && now !== was)
        this.#quietUntil = performance.now() + BAR_GUARD_MS;
      was = now;
    });
  }
  /** A pull is no second tap: one that was too short, and another at once. */
  pull = (run: () => void) => () => {
    if (this.#current()) run();
  };
  press = (run: () => void) => () => {
    if (this.#current() && performance.now() >= this.#quietUntil) run();
  };
}
