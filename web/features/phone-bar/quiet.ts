import { BAR_GUARD_MS } from "./model";

/** A second tap of the finger that opened something is not a press on what came up under it. */
export class Quiet {
  #until = 0;
  start = () => {
    this.#until = performance.now() + BAR_GUARD_MS;
  };
  /** For `onclickcapture`. A key's click has no `detail`. */
  guard = (event: MouseEvent) => {
    if (event.detail === 0 || performance.now() >= this.#until) return;
    event.preventDefault();
    event.stopPropagation();
  };
}
