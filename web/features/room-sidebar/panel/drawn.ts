import type { SidebarBridge } from "../../../app/sidebar";
import { studioType } from "../../../lib/components/type";
import { cn } from "../../../lib/studio/cn";
import type { Epic, Room } from "../../../../shared/room";
import type { RoomMutations } from "../session";

/** The threads as drawn: a state the menu just set shows in the inbox at once (optimistic), before the room's copy. A
 *  thread killed here leaves the list at once (killThread). The same room comes back while nothing waits. */
export function roomAsDrawn(
  room: Room,
  owner: Pick<RoomMutations, "killed" | "drawn">,
): Room {
  const epics = room.epics
    .filter((epic) => !owner.killed(epic.id))
    .map((epic) => owner.drawn(epic));
  return epics.length !== room.epics.length ||
    epics.some((epic, index) => epic !== room.epics[index])
    ? { ...room, epics }
    : room;
}

/** People who can be named in a dialog of the room. */
export const peopleOf = (room: Room, name: (email: string) => string) =>
  room.members.map((email) => ({ email, name: name(email) }));

/** What waits on you in the main thread. */
export const mainWaits = (
  vb: Pick<SidebarBridge, "waitsIn" | "needsYouIn">,
) => ({
  waits: vb.waitsIn("main"),
  count: vb.needsYouIn("main"),
});
export const rowButton = { class: "w-auto" };

export const panelClass = (dm: boolean) =>
  cn(
    studioType,
    // The page's background: a computer's box (RoomLayoutFrame, thread a2bc8406) and a phone's threads panel (msg 3364).
    "flex h-full min-h-[32rem] flex-col overflow-x-hidden bg-background p-2 text-sm leading-5 text-sidebar-foreground",
    // Expanded, the sections take their full height and the sidebar scrolls whole.
    // A phone's title menu keeps its shortcuts and the room's row in place:
    // only the epics scroll (Gimenes #3775).
    "gap-6 overflow-y-auto overscroll-contain max-md:min-h-0 max-md:overflow-y-hidden",
    // A room on a computer: only its thread list scrolls (InboxList, Fixados on its top); the chip bar stays put.
    !dm && "md:overflow-y-hidden",
  );
