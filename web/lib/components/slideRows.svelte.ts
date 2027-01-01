import { untrack } from "svelte";
import { createFlipList } from "./flipList";

/** The rows of a list slide to their new places when the order changes (flipList.ts). Call it while the component that
 *  draws the list starts. */
export function slideRows(
  rows: () => Iterable<HTMLElement>,
  order: () => string,
) {
  const flip = createFlipList(rows);
  const now = $derived(order());
  $effect.pre(() => {
    void now;
    untrack(flip.measure);
  });
  $effect(() => {
    void now;
    untrack(flip.play);
  });
}
