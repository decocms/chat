import type { ChatBridge, ChatMessage } from "../../../app/chatTypes";
import type { Room } from "../../../../shared/room";
import { isGroupBook } from "../../room-scope/groupBook";

/** The words of the link to a thread's first message. A sub-thread's origin is a message in its parent thread (Gui
 *  #6781): the link names that thread. */
export function originPlace(
  origin: ChatMessage,
  room: Room,
  vb: Pick<ChatBridge, "t">,
) {
  const parent =
    origin.thread === "main"
      ? undefined
      : room.epics.find((epic) => epic.id === origin.thread)?.title;
  if (parent) return vb.t("ver em “{thread}”", { thread: parent });
  return room.book.dm || isGroupBook(room.book)
    ? vb.t("ver na conversa")
    : vb.t("ver na sala principal");
}
