import { untrack } from "svelte";
import { createFlipList } from "../../../lib/components/flipList";

/** The rows slide to their new places when the order changes (flipList.ts). */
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
