import { tick, untrack } from "svelte";
import type { OpenedRoom } from "./openRoom";
import type { SceneRead } from "./types";

/** Tells the room's data that the chat on screen is the one of this revision. */
export function reportChat(room: OpenedRoom, read: SceneRead) {
  const shown = () => read.view?.chatRevision;
  $effect(() => {
    const revision = shown();
    if (revision === undefined) return;
    void tick().then(() => {
      if (room.current() && room.owner.current() && untrack(shown) === revision)
        room.owner.chatRendered(revision);
    });
  });
}
