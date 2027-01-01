import { untrack } from "svelte";
import type { ChatFieldProps } from "./types";

const SETTLE_MS = 600;
/** The phone's bottom bar: the arrow stays after a send, off, until the finger is up and a moment has passed. The same
 *  moment after the box opens, where the mic comes up under the finger. */
export class FieldSettle {
  /** A message just went: the arrow stays in the mic's place. */
  sent = $state(false);
  /** The mic takes no press. */
  still = $state(false);
  /** `resting`, as the last effect saw it. The field's blur reads this one: a field that has the focus gets a blur also
   *  while its thread leaves the page, and a prop must not be read then (Svelte's `derived_inert`). */
  rested: boolean;
  #props: ChatFieldProps;
  #pressing = false;
  #timer: ReturnType<typeof setTimeout> | undefined;
  constructor(props: ChatFieldProps) {
    this.#props = props;
    $effect(() => {
      if (props.settles) return untrack(() => this.#listen());
    });
    this.rested = props.resting;
    $effect(() => {
      const { resting } = props;
      if (this.rested && !resting) untrack(() => this.#hold());
      this.rested = resting;
    });
  }
  #listen() {
    const off = new AbortController(),
      options = { capture: true, signal: off.signal };
    document.addEventListener("pointerdown", this.#down, options);
    document.addEventListener("pointerup", this.#up, options);
    document.addEventListener("pointercancel", this.#up, options);
    return () => {
      clearTimeout(this.#timer);
      off.abort();
    };
  }
  #down = () => {
    this.#pressing = true;
  };
  #up = () => {
    this.#pressing = false;
    if (this.still && this.#timer === undefined) this.#done();
  };
  #done() {
    if (!this.#pressing) this.sent = this.still = false;
  }
  #hold() {
    if (!this.#props.settles) return;
    this.still = true;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      this.#timer = undefined;
      this.#done();
    }, SETTLE_MS);
  }
  /** What you wrote goes now. */
  send() {
    const { ready, sendDisabled, settles } = this.#props;
    if (!settles || !ready || sendDisabled) return;
    this.sent = true;
    this.#hold();
  }
}
