import type { Message, Room } from "../../../shared/room";
/** Hook visibility is a projection; authoritative records stay unchanged, including unloaded-thread origins. */
export const permissionAsk = (message: Message) =>
  message.kind === "agent" &&
  /^\u23f8/.test(message.text || "") &&
  /"options":\["Aprovar","Negar"\]/.test(message.choices || "");
// The private-ask rule is shared with the CLI hub's replica (shared/replica/privacy.ts).
export {
  messageById,
  privateAskForOther,
} from "../../../shared/replica/privacy";
import {
  messageById,
  privateAskForOther,
} from "../../../shared/replica/privacy";
export function permissionReply(room: Room, message: Message): boolean {
  if (!message.reply_to || message.kind === "agent") return false;
  const prompt = messageById(room, message.reply_to);
  return !!prompt && permissionAsk(prompt) && prompt.author === message.author;
}
export function visibleMessage(room: Room, message: Message): boolean {
  const parent =
    message.reply_to == null ? undefined : messageById(room, message.reply_to);
  return (
    message.tag !== "fire" &&
    !privateAskForOther(room, message) &&
    !privateAskForOther(room, parent) &&
    !permissionReply(room, message)
  );
}
export const visibleChatMessages = (room: Room, thread: string) =>
  room.messages.filter(
    (message) => message.thread === thread && visibleMessage(room, message),
  );
