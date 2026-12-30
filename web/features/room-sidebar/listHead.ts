// The head of a room's thread list (version B, decocms/chat#1564): the top bar (ListTopBar) and the pills (ListPills),
// as the loaded room draws them (InboxList) and as the loading room draws them (RoomSkeleton). Both read the same
// classes and the same pills from here, and draw the same components, so the skeleton cannot show an older sidebar
// than the room (Pamela, deco.chat thread 88c30e5a: the skeleton still drew the chips with the pin and the search).
import { inboxChips } from "./inbox";
import type { RoomPill } from "../list-pills/model";

/** ListTopBar's place in a room's sidebar: the sidebar's own padding, on a phone too. */
export const ROOM_TOP_BAR = "mx-0! px-3! max-md:px-1!";
/** ListPills' place under it. */
export const ROOM_PILLS = "px-3 pt-2 pb-1 max-md:px-1";

/** Each pill's label and tooltip (pt; the app's `t` translates them). Done threads stay in Todas (Gimenes: no Done
 *  chip). */
export const ROOM_PILL_TEXT: Record<RoomPill, readonly [string, string]> = {
  you: ["Pra você", "Threads que esperam por você"],
  all: ["Todas", "Todas as threads da sala, feitas também"],
  unread: ["Não lidas", "Só as threads com novidade para você"],
  pins: ["Fixados", "Os itens fixados da sala"],
};

/** The pill row of a room: Pra você and Todas in inboxChips' order, then Não lidas and Fixados, among `pills`. */
export const roomPillRow = (
  pills: readonly RoomPill[],
  t: (text: string) => string,
  unread?: number,
) =>
  [...inboxChips(), ...pills.filter((pill) => pill !== "you" && pill !== "all")]
    .filter((pill) => pills.includes(pill))
    .map((id) => ({
      id,
      label: t(ROOM_PILL_TEXT[id][0]),
      tooltip: t(ROOM_PILL_TEXT[id][1]),
      count: id === "unread" ? unread : undefined,
    }));
