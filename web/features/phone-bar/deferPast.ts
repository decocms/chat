import { get, type Readable } from "svelte/store";
import type { RoomLayoutController } from "../room-layout/types";

/** What goes somewhere else waits for what is open over the page: the file viewer's entry first, then the room's sheet
 *  and the layers of the phone's bottom bar. False: nothing is open, go now. */
export function deferPast(
  viewer: {
    state: Readable<{ open: boolean }>;
    closeUser(): void;
    deferNavigation(callback: () => void): boolean;
  },
  layout: Pick<RoomLayoutController, "layer" | "deferNavigation">,
  options: {
    current(): boolean;
    /** The composer that is open stays: what comes next is for it ("Responder"). */
    keepComposer?: boolean;
  },
  run: () => void,
): boolean {
  const open = layout.layer.peek();
  // A file over the composer: its entry is on top of the composer's, so it goes first, or the composer's stays behind.
  if (open && get(viewer.state).open) viewer.closeUser();
  const past = (go: () => void) =>
    !(options.keepComposer && layout.layer.peek() === "compose") &&
    layout.deferNavigation(go);
  if (
    viewer.deferNavigation(() => {
      if (options.current() && !past(run)) run();
    })
  )
    return true;
  return past(run);
}
