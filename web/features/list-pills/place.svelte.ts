import { getContext, setContext } from "svelte";

type Pill = { id: string; label: string; tooltip: string; count?: number };
/** The pills of a list that is on screen: what they are, which one is chosen, and the way to choose. */
export type PillsHere = {
  readonly pills: readonly Pill[];
  readonly active: string;
  pick(id: string): void;
};
const PLACE = Symbol("list-pills");

/** Who draws the pills of a list in its place: with the phone's bar they are in its drawer. */
export class PillsPlace {
  now = $state.raw<PillsHere | null>(null);
  #on: () => boolean;
  constructor(on: () => boolean) {
    this.#on = on;
  }
  get on() {
    return this.#on();
  }
  /** The name of the chosen one. */
  get label() {
    const { now } = this;
    return now?.pills.find((pill) => pill.id === now.active)?.label;
  }
  /** A list is on screen, until what this returns is called. */
  show(here: PillsHere) {
    this.now = here;
    return () => {
      if (this.now === here) this.now = null;
    };
  }
}
export const setPillsPlace = (place: PillsPlace) =>
  setContext(PLACE, place) as PillsPlace;
export const pillsPlace = () => getContext<PillsPlace | undefined>(PLACE);
