import { untrack } from "svelte";
import { createFlipList } from "../../../lib/components/flipList";

/** A row that moves (a new message took it to the top) slides to its new place, as in the DM list and the Inbox
 *  (flipList.ts): a reorder in the same list (`scope`: the room and the pill) slides, a new list does not. */
export function slideRows(
  wraps: () => Iterable<HTMLElement>,
  order: () => string,
  scope: () => string,
) {
  const flip = createFlipList(wraps);
  let drawn = "";
  const before = (next: string) => {
    if (next === drawn) flip.measure();
    else flip.forget();
    drawn = next;
  };
  // The text, not the room that it is made from: an event with the rows in the same places measures nothing.
  const place = $derived(scope());
  $effect.pre(() => {
    void order();
    const next = place;
    untrack(() => before(next));
  });
  $effect(() => {
    void order();
    untrack(flip.play);
  });
}
