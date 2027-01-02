import { BAR_GUARD_MS } from "./model";

/** The bar is at the same place on every page of a room, and at the foot of its drawer: the second tap of the finger that
 *  closed a pane, the drawer or the composer is not a press on the bar that comes. Made while the component starts (it
 *  has an effect). */
export class RowGuard {
  #current: () => boolean;
  #quietUntil = 0;
  /** `turns`: what changes when another row takes the place. */
  constructor(turns: () => unknown, current: () => boolean) {
    this.#current = current;
    let first = true;
    $effect.pre(() => {
      void turns();
      // A page that opens takes a press at once.
      if (!first) this.#quietUntil = performance.now() + BAR_GUARD_MS;
      first = false;
    });
  }
  press = (run: () => void) => () => {
    if (this.#current() && performance.now() >= this.#quietUntil) run();
  };
}
