import type { Room } from "../../../../shared/room";
import { agentQueue } from "../model";
import type { RoomAgentState } from "../room";
import { roomAgentText } from "../roomCopy";
export type QueueItem = ReturnType<typeof agentQueue>[number];
export type QueueLanguage = "pt" | "en";
type QueueView = Pick<
  RoomAgentState,
  "room" | "now" | "dismissId" | "dismissPhase"
>;

/** What waits for an agent of yours. Optimistic dismiss: the row leaves at once; a refused dismiss (phase "error") brings it back. */
export const waitingItems = (view: QueueView): QueueItem[] =>
  view.room
    ? agentQueue(view.room, view.now).filter(
        (item) =>
          item.message.id !== view.dismissId || view.dismissPhase === "error",
      )
    : [];

/** The title of the thread of an item, or "Principal". */
export const placeOf = (
  item: QueueItem,
  room: Room | null,
  lang: QueueLanguage,
) =>
  room?.epics.find((epic) => epic.id === item.message.thread)?.title ||
  roomAgentText(lang, "main");

/** The first words of an item, on one line. */
export const excerptOf = (item: QueueItem) =>
  item.message.text.replace(/\s+/g, " ").slice(0, 120);

export const phaseKey = (item: QueueItem) =>
  item.phase === "blocked"
    ? "blocked"
    : item.phase === "doing"
      ? "doing"
      : "queued";

/** The queue shows this many items until you ask for more. */
export const FEW_ITEMS = 4;
