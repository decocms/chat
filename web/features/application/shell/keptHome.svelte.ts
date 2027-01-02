import { untrack } from "svelte";
import type { ShellPlace } from "./place.svelte";

/** A phone that starts in a room builds its home after this quiet time. */
const HOME_READY_MS = 2000;
/**
 * A phone keeps its lists under the page they opened, not drawn: building them again on Back was a skeleton until the
 * network answered. Started in a room (a link, the foot bar's Inbox), they are built once your account is here and the
 * page is quiet, so the first way back, or a tap on Threads, finds them too.
 */
export class KeptHome {
  #place: ShellPlace;
  #phone: () => boolean;
  #built = $state(false);
  #left = false;
  /** `signedIn` is read at each news of the account: each one starts the quiet time again. */
  constructor(
    place: ShellPlace,
    phone: () => boolean,
    signedIn: () => boolean,
    /** Loads the home's code. */
    load: () => void,
    /** Back at the list: a change that no event told it (a thread deleted or done in a room) comes with a new read, as
     *  before the list was kept. The rows stay drawn. */
    readAgain: () => void,
  ) {
    this.#place = place;
    this.#phone = phone;
    const ready = () => {
      load();
      this.#built = true;
    };
    $effect(() => {
      if (this.#built || !phone()) return;
      if (place.phoneHome) {
        this.#built = true;
        return;
      }
      if (!signedIn()) return;
      const timer = setTimeout(ready, HOME_READY_MS);
      return () => clearTimeout(timer);
    });
    $effect(() => {
      if (!this.kept) return;
      if (this.away) this.#left = true;
      else if (this.#left) {
        this.#left = false;
        untrack(readAgain);
      }
    });
  }
  readonly kept = $derived.by(
    () => (this.#built || this.#place.phoneHome) && this.#phone(),
  );
  /** Another page is on screen, over the kept list. */
  readonly away = $derived.by(() => this.kept && !this.#place.phoneHome);
}
