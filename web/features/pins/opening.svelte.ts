import { livePin, resolvePin } from "./model";
import {
  pinFilesPending,
  requestPinnedFiles,
  type PinsSession,
} from "./session";
import type { PinnedItemsProps } from "./types";

/**
 * What a click on a pin opens. A file or an app opens in the room, a live pin opens in the floating window (this tab
 * only), and a file that this browser does not know yet opens when the room's file list arrives.
 */
export function createPinOpening(
  read: () => PinnedItemsProps,
  interactive: () => boolean,
) {
  let liveOpen = $state.raw<string | null>(null);
  let fileToOpen = $state.raw<string | null>(null);
  let requestedFrom = $state.raw<PinsSession | null>(null);
  const liveTarget = $derived(livePin(read().room, liveOpen));

  function forgetFile() {
    fileToOpen = null;
    requestedFrom = null;
  }
  $effect(() => {
    if (!fileToOpen) return;
    const { room, session } = read();
    if (
      requestedFrom !== session ||
      !session.active ||
      session.roomId !== room.id
    )
      return forgetFile();
    const pin = room.pins?.find(
      (pin) => pin.id === fileToOpen && pin.kind === "file",
    );
    if (!pin) return forgetFile();
    const target = resolvePin(pin, room);
    if (target.kind === "file") {
      forgetFile();
      read().onopenfile(target.file);
    } else if (room.filesAll) forgetFile();
  });

  return {
    /** The live pin in the floating window. */
    get liveTarget() {
      return liveTarget;
    },
    isLiveOpen: (id: string) => liveOpen === id,
    closeLive() {
      liveOpen = null;
    },
    activate(id: string) {
      if (!interactive()) return;
      const { onopenlive, room, session } = read();
      // Resolve again at the action boundary; a removed pin/file is not kept alive by a stale row closure.
      const pin = room.pins?.find((pin) => pin.id === id);
      if (!pin) return;
      const target = resolvePin(pin, room);
      if (target.kind === "file") read().onopenfile(target.file);
      if (target.kind === "app") read().onopenapp(target.app);
      if (target.kind === "live") {
        if (onopenlive) onopenlive(id);
        else liveOpen = liveOpen === id ? null : id;
      }
      if (target.kind === "file-unloaded") {
        requestedFrom = session;
        fileToOpen = id;
        requestPinnedFiles(
          session,
          room,
          read().send,
          !pinFilesPending(session),
        );
      }
    },
  };
}
