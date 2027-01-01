/** How long a recorded room's call can be without its recorder before the warning shows. */
const RECORDER_GRACE_MS = 45_000;

/** In a room whose calls are recorded, a call without the recorder is a problem to see. The recorder takes some
 *  seconds to join, so the warning waits. `missing`: the recorder should be in my call now, and it is not. */
export function createRecorderWait(missing: () => boolean) {
  let over = $state.raw(false);
  // Only the answer counts. The call's view is a new object each time that someone speaks: read in the effect, it
  // started the wait again each time, and the warning never came while people talked.
  const waiting = $derived(missing());
  $effect(() => {
    if (!waiting) {
      over = false;
      return;
    }
    const timer = setTimeout(() => {
      over = true;
    }, RECORDER_GRACE_MS);
    return () => clearTimeout(timer);
  });
  return {
    /** The recorder had its time, and it did not come. */
    get over() {
      return waiting && over;
    },
  };
}
