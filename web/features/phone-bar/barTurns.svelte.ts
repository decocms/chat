import { tick, untrack } from "svelte";
import { closedByKey, buttonAt, focusButton, focusLost } from "./rowFocus";

/** The bar changes its place as the page changes (the field's pill, alone, none over the search), and the composer over a
 *  pane takes it: the button that had the focus has it in the next one, and what closed leaves the focus on what opens it
 *  again. Made while the component starts (it has effects). */
export class BarTurns {
  /** It comes back in the composer's place. */
  returns = $state.raw(false);
  #current: () => boolean;
  #byKey = false;
  #held: string | null = null;
  /** What had the focus last. */
  #last: Element | null = null;
  constructor(
    here: () => string,
    composing: () => boolean,
    current: () => boolean,
  ) {
    this.#current = current;
    let was = untrack(() => ({ here: here(), composing: composing() }));
    // Before a row goes: what had the focus in it has it in the other one after.
    $effect.pre(() => {
      void here();
      // The field's pill can take its row away first: the focus went with it, and nothing else has it.
      const gone = this.#last && !this.#last.isConnected && focusLost();
      this.#held = buttonAt(gone ? this.#last : document.activeElement);
    });
    $effect(() => {
      const now = { here: here(), composing: composing() },
        composed = was.composing && !now.composing,
        from = was.here;
      was = now;
      if (composed) {
        this.returns = true;
        // Closed with a finger, the composer leaves no focus: the phone's keyboard stays closed.
        if (this.#byKey) this.#focus("[data-phone-bar-write]");
      } else if (from !== now.here)
        this.#focus(
          from === "search" ? "[data-phone-bar-place]" : this.#held,
          // After a finger it shows no ring. The browser would draw one, because the search's field had the focus.
          from === "search" && !this.#byKey ? { focusVisible: false } : {},
        );
    });
  }
  #focus(button: string | null, look: { focusVisible?: boolean } = {}) {
    this.#byKey = false;
    if (button)
      void tick().then(() => {
        if (this.#current() && focusLost()) focusButton(button, look);
      });
  }
  noteFocus = (event: FocusEvent) => {
    this.#last = event.target instanceof Element ? event.target : null;
  };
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
}
