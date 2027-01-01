/** Phone: swipe the item sideways to move. */
export class Swipe {
  /** The finger's offset, in px (0: in place). */
  dx = $state(0);
  /** A finger is on the item. */
  held = $state(false);
  #x = 0;
  #y = 0;
  #lock: "x" | "y" | null = null;
  #step: (by: 1 | -1) => void;
  constructor(step: (by: 1 | -1) => void) {
    this.#step = step;
  }
  down = (event: PointerEvent) => {
    this.#x = event.clientX;
    this.#y = event.clientY;
    this.held = true;
    this.dx = 0;
    this.#lock = null;
  };
  move = (event: PointerEvent) => {
    if (!this.held) return;
    const x = event.clientX - this.#x,
      y = event.clientY - this.#y;
    if (this.#lock === null && (Math.abs(x) > 8 || Math.abs(y) > 8))
      this.#lock = Math.abs(x) > Math.abs(y) ? "x" : "y";
    if (this.#lock === "x") this.dx = x;
  };
  up = () => {
    if (!this.held) return;
    if (this.#lock === "x" && Math.abs(this.dx) > 70)
      this.#step(this.dx < 0 ? 1 : -1);
    this.held = false;
    this.dx = 0;
  };
}
