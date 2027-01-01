import { untrack } from "svelte";
import { tourNext, type Box } from "../model";
import type { Tour } from "../tour";
import { sameBox, stopsOnScreen, tourArea } from "./tourArea";

/** Follows the area of the stop on screen. Each frame while it runs: where the area is now (the page can scroll, a room
 *  can still be opening). A stop that stays away for a moment is passed. */
export function createFollow(props: () => { tour: Tour; at: number }) {
  let hole = $state.raw<Box | null>(null),
    shown = $state.raw<readonly number[]>([]);
  const at = $derived(props().at);
  function follow(at: number) {
    const { tour } = props();
    let frame = 0,
      missing = 0;
    const loop = () => {
      const box = tourArea(at);
      if (box) {
        missing = 0;
        if (!sameBox(hole, box)) hole = box;
        const on = stopsOnScreen().flatMap((on, index) => (on ? [index] : []));
        if (on.join() !== shown.join()) shown = on;
      } else if (++missing > 45) {
        const after = tourNext(at, stopsOnScreen());
        if (after === null) tour.stop();
        else tour.go(after);
        return;
      }
      frame = requestAnimationFrame(loop);
    };
    loop();
    return () => {
      cancelAnimationFrame(frame);
      hole = null;
    };
  }
  $effect(() => {
    const stop = at;
    return untrack(() => follow(stop));
  });
  return {
    /** The area, null while it is not on the page. */
    get hole() {
      return hole;
    },
    /** The stops that have an area now, in order. */
    get shown() {
      return shown;
    },
  };
}
