import { createCell, type Reading } from "../../lib/cell.svelte";
/** The tour's place: the stop on screen (an index of TOUR_STOPS), or null when it is not running. One per page: the
 * onboarding starts it at its end, and the rail's guide menu ("Ver o tour") starts it again. AppShell draws it. */
type TourState = { stop: number | null; run: number };
function createTour() {
  const state = createCell<TourState>({ stop: null, run: 0 });
  return {
    state: state as Reading<TourState>,
    start() {
      state.update((value) => ({ stop: 0, run: value.run + 1 }));
    },
    go(stop: number) {
      state.update((value) =>
        value.stop === null ? value : { ...value, stop },
      );
    },
    stop() {
      state.update((value) => ({ ...value, stop: null }));
    },
  };
}
export type Tour = ReturnType<typeof createTour>;
/** The page's tour. */
export const tour = createTour();
