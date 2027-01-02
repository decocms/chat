import { untrack } from "svelte";

/** Holds a notice (`holdNotice`) while `failed` is true: made once, and taken away when it is solved. `failed` reads one
 *  value of a state that changes for other reasons too, and those changes do not make the notice again: its row would
 *  go and come in a second time. Call it while a component starts. */
export function noticeWhile(failed: () => boolean, hold: () => () => void) {
  const now = $derived.by(failed);
  $effect(() => {
    if (now) return untrack(hold);
  });
}
