import type { BriefRow } from "../brief";

const LONG_PRESS_MS = 450;

/** A tap on a row opens it. On a phone a long press opens its actions in a sheet. */
export class RowPress {
  /** The row of the sheet; it stays while the sheet goes away. */
  held = $state.raw<BriefRow | null>(null);
  sheet = $state(false);
  #press: {
    timer: ReturnType<typeof setTimeout>;
    x: number;
    y: number;
  } | null = null;
  #swallow = false;
  #wide: () => boolean;
  #open: (row: BriefRow) => void;
  constructor(wide: () => boolean, open: (row: BriefRow) => void) {
    this.#wide = wide;
    this.#open = open;
    $effect(() => this.#cancel);
  }
  #cancel = () => {
    if (this.#press) clearTimeout(this.#press.timer);
    this.#press = null;
  };
  #hold(row: BriefRow) {
    this.held = row;
    this.sheet = true;
  }
  close = () => {
    this.sheet = false;
  };
  /** An action of the sheet, on its row. */
  act(run: (row: BriefRow) => void) {
    const row = this.held;
    this.sheet = false;
    if (row) run(row);
  }
  on(row: BriefRow) {
    return {
      onpointerdown: (event: PointerEvent) => {
        this.#swallow = false;
        this.#cancel();
        if (this.#wide() || event.pointerType === "mouse") return;
        const { clientX: x, clientY: y } = event;
        this.#press = {
          x,
          y,
          timer: setTimeout(() => {
            this.#press = null;
            this.#swallow = true;
            this.#hold(row);
          }, LONG_PRESS_MS),
        };
      },
      onpointermove: (event: PointerEvent) => {
        const press = this.#press;
        if (
          press &&
          Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8
        )
          this.#cancel();
      },
      onpointerup: this.#cancel,
      onpointercancel: this.#cancel,
      oncontextmenu: (event: MouseEvent) => {
        if (this.#wide()) return;
        event.preventDefault();
        if (this.#press) this.#swallow = true;
        this.#cancel();
        this.#hold(row);
      },
      onclick: (event: MouseEvent) => {
        // A long press that opened the sheet is not also a tap on the row.
        if (this.#swallow) {
          this.#swallow = false;
          event.preventDefault();
          return;
        }
        this.#open(row);
      },
    };
  }
}
