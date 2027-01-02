import { getContext, setContext, untrack } from "svelte";
import type { RoomLayoutController } from "../room-layout/types";

const KEY = Symbol("back-closes");
type Open = RoomLayoutController["openView"];
/** The room gives its layout to the views inside it. */
export const provideBackCloses = (layout: { openView: Open }) =>
  setContext<Open>(KEY, layout.openView);

/** While `open()` is true, the system's Back calls `close` and stays on the page, on a phone with the phone's bottom bar
 *  (layers.ts). Outside a room, and without the bar, it does nothing. */
export function backCloses(open: () => boolean, close: () => void) {
  const openView = getContext<Open | undefined>(KEY);
  if (!openView) return;
  $effect(() => {
    if (open()) return untrack(() => openView(close));
  });
}
