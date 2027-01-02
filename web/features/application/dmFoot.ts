// A DM on a computer is drawn in the home's layout (AppShell): its DM list and user center are the shell's, not the
// room's. The room's own part of that foot (your agents for this conversation, their switches) is a snippet the open
// DM's RoomScene hands here; AppShell draws it in its user center, where the room sidebar drew it.
import type { Snippet } from "svelte";
import { createCell } from "../../lib/cell.svelte";

export const dmFoot = createCell<Snippet | null>(null);
/** Puts your agents of the open conversation there; the cleanup takes them out, unless another room's came. */
export function showDmFoot(agents: Snippet) {
  dmFoot.set(agents);
  return () => {
    if (dmFoot.peek() === agents) dmFoot.set(null);
  };
}
