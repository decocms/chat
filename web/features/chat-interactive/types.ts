import type { Message, Room } from "../../../shared/room";
import type { ChatActions, ChatBridge } from "../../app/chatTypes";

/** What every interactive part of a message gets. */
export type InteractiveProps = {
  message: Message;
  room: Room;
  actions: ChatActions;
  vb: ChatBridge;
};
