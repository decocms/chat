import { pressKey, SLOT_GUARD_MS, SLOT_TOUCH_MS } from "../slotMachine";

function stop(event: Event) {
  event.preventDefault();
  event.stopPropagation();
}
/** A finger, the pointer or the keyboard on the slot: what shows then does not change under it. And a press that comes
 *  right after a change does nothing. */
export class SlotHold {
  /** The row's box. */
  box = $state.raw<HTMLElement | null>(null);
  /** Changes when a hold ends, so what waited is decided again. */
  released = $state(0);
  #touchedAt = -SLOT_TOUCH_MS;
  #changedAt = -SLOT_GUARD_MS;
  /** Your own press: the row may change at once, whatever has the focus. */
  #pressed = false;
  #timer: ReturnType<typeof setTimeout> | undefined;
  constructor() {
    $effect(() => () => clearTimeout(this.#timer));
  }
  held = () => {
    if (performance.now() - this.#touchedAt < SLOT_TOUCH_MS) return true;
    const focus = document.activeElement;
    return (
      !this.#pressed &&
      !!focus &&
      !!this.box?.contains(focus) &&
      focus.matches(":focus-visible")
    );
  };
  #release = () => {
    this.released++;
  };
  touch = () => {
    this.#pressed = false;
    this.#touchedAt = performance.now();
    clearTimeout(this.#timer);
    this.#timer = setTimeout(this.#release, SLOT_TOUCH_MS + 20);
  };
  /** Runs what a button of the row does: nothing is held for your own press. */
  press(run?: () => void) {
    this.#pressed = true;
    this.#touchedAt = -SLOT_TOUCH_MS;
    run?.();
    this.#release();
  }
  changed = () => {
    this.#changedAt = performance.now();
  };
  /** What is under the finger changed a moment ago: a press now was for what was there before. */
  early = () => performance.now() - this.#changedAt < SLOT_GUARD_MS;
  guardClick = (event: MouseEvent) => {
    if (this.early()) stop(event);
  };
  /** The same for the keys that press. A key that is held is one press: its repeats would answer what it opened. */
  guardKey = (event: KeyboardEvent) => {
    if (pressKey(event.key) && (event.repeat || this.early())) stop(event);
  };
  focusIn = () => {
    this.#pressed = false;
  };
  focusOut = () => queueMicrotask(this.#release);
}
