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
  layout: Pick<
    RoomLayoutController,
    "layer" | "deferNavigation" | "hasView" | "read"
  >,
  options: {
    current(): boolean;
    /** The composer that is open stays: what comes next is for it ("Responder"). */
    keepComposer?: boolean;
  },
  run: () => void,
): boolean {
  const open = get(layout.layer);
  // A file over the composer: its entry is on top of the composer's, so it goes first, or the composer's stays behind.
  if (open && get(viewer.state).open) viewer.closeUser();
  // The field of a conversation has no layer: what is open there is only a view that closes by itself (a message's sheet).
  const writing = () => {
    const layer = get(layout.layer);
    return (
      layer === "compose" ||
      (!layer && layout.hasView() && !layout.read().sheet)
    );
  };
  const past = (go: () => void) =>
    !(options.keepComposer && writing()) && layout.deferNavigation(go);
  if (
    viewer.deferNavigation(() => {
      if (options.current() && !past(run)) run();
    })
  )
    return true;
  return past(run);
}
