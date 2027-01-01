import { tick, untrack } from "svelte";
import { BAR_GUARD_MS } from "./model";
import { closedByKey } from "./rowFocus";

/** The bar and the composer take turns at the foot: the tap that closed the composer does not press the bar that comes
 *  back, and what a key closed leaves the focus on what opens it again. Made while the component starts (it has
 *  effects). */
export class BarTurns {
  /** The bar on screen. */
  root = $state.raw<HTMLElement | null>(null);
  /** It comes back in the composer's place. */
  returns = $state.raw(false);
  #current: () => boolean;
  #quietUntil = 0;
  #byKey = false;
  constructor(
    composing: () => boolean,
    searching: () => boolean,
    current: () => boolean,
  ) {
    this.#current = current;
    let was = untrack(() => ({
      composing: composing(),
      searching: searching(),
    }));
    $effect(() => {
      const now = { composing: composing(), searching: searching() },
        composed = was.composing && !now.composing,
        searched = was.searching && !now.searching;
      was = now;
      if (composed) {
        this.#quietUntil = performance.now() + BAR_GUARD_MS;
        this.returns = true;
      }
      if (composed) this.#focus("[data-phone-bar-write]");
      else if (searched) this.#focus("[data-phone-bar-place]");
    });
  }
  /** Closed with the keyboard, the composer and the search leave the focus on what opens them again. */
  #focus(button: string) {
    if (!this.#byKey) return;
    this.#byKey = false;
    void tick().then(() => {
      const focused = document.activeElement;
      if (
        this.#current() &&
        (!focused ||
          focused === document.body ||
          // Voltar closed the pane: it is still there, but it does not open it again.
          focused.closest("[data-phone-bar-back]"))
      )
        this.root
          ?.querySelector<HTMLElement>(button)
          ?.focus({ preventScroll: true });
    });
  }
  noteKey = (event: KeyboardEvent) => {
    this.#byKey = closedByKey(event);
  };
  notePointer = () => {
    this.#byKey = false;
  };
  /** A finger has no such button: a screen reader or a keyboard pressed it. */
  noteClose = (event: MouseEvent) => {
    if (
      event.target instanceof Element &&
      event.target.closest("[data-composer-close]")
    )
      this.#byKey = true;
  };
  press = (run: () => void) => () => {
    if (this.#current() && performance.now() >= this.#quietUntil) run();
  };
}
