import { attachSlotHost } from "../../snackbar/store";
import type { ComposerSlotProps } from "../ComposerSlot.svelte";

type Given = {
  readonly props: ComposerSlotProps;
  /** The slot that draws the results now. */
  readonly current: number | null;
};
/** Which slot draws the results: this one while it is on screen (a hidden composer has no width). */
export class SlotHost {
  /** Any node of the slot: its parent is the composer's box. */
  root = $state.raw<HTMLElement | null>(null);
  #given: Given;
  #wide = $state(false);
  #id = $state<number | null>(null);
  /** One value: the composer gets its props again at each update of the room, and that alone must not detach the slot,
   *  which ends the field's error. */
  #hosts = $derived.by(() => {
    const { place, covered, active = true } = this.#given.props;
    return place !== "foot" && this.#wide && !covered && active;
  });
  /** `onleave`: another slot draws the results from now on. */
  constructor(given: Given, onleave: () => void) {
    this.#given = given;
    $effect(() => {
      const box = this.root?.parentElement;
      if (given.props.place === "foot" || !box) return;
      const measure = () => (this.#wide = box.offsetWidth > 0);
      measure();
      const observer = new ResizeObserver(measure);
      observer.observe(box);
      return () => observer.disconnect();
    });
    $effect(() => {
      if (!this.#hosts) return;
      const { id, detach } = attachSlotHost();
      this.#id = id;
      return () => {
        onleave();
        this.#id = null;
        detach();
      };
    });
  }
  get own() {
    const { props, current } = this.#given;
    return props.place === "foot"
      ? current === null
      : this.#id !== null && current === this.#id;
  }
}
