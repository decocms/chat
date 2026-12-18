import type { Message, Room } from "../../../shared/room";
import { isReceiveOnlyConversation } from "../../../shared/dm";
import {
  permissionTarget,
  type PermissionTarget,
} from "../../../shared/approveRules";
/** auto: closed by "Aprovar tudo" (the server approved it, src/agent.ts permission_wait). dismissed: closed by its
 *  person without an answer (the x or Esc on the request, the ask.dismiss command). */
export type Choices = {
  options: string[];
  multi: boolean;
  closed: boolean;
  auto?: boolean;
  dismissed?: boolean;
  /** A permission ask's tool and URL hosts (the hook's, src/book.ts agentPost): "Aprovar sempre" makes its rule. */
  target?: PermissionTarget;
};
export function choicesOf(raw: Message["choices"]): Choices | null {
  if (!raw || raw.length > 16384) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (
      !value ||
      typeof value !== "object" ||
      !("options" in value) ||
      !Array.isArray(value.options) ||
      value.options.length < 2 ||
      value.options.length > 8 ||
      value.options.some(
        (o) => typeof o !== "string" || !o.trim() || o.length > 120,
      )
    )
      return null;
    const target =
      "target" in value ? permissionTarget(value.target) : undefined;
    return {
      options: value.options,
      multi: "multi" in value && value.multi === true,
      closed: "closed" in value && !!value.closed,
      ...("closed" in value && value.closed === "auto" ? { auto: true } : {}),
      ...("closed" in value && value.closed === "dismissed"
        ? { dismissed: true }
        : {}),
      ...(target ? { target } : {}),
    };
  } catch {
    return null;
  }
}
/** The non-agent replies of the room by the message they answer, each list in id order: one pass over the messages,
 *  so a view that asks `answerOf` for every row builds it once (a `$derived` of `room.messages`) and passes it on. */
export type ReplyIndex = ReadonlyMap<number, readonly Message[]>;
export function replyIndex(messages: readonly Message[]): ReplyIndex {
  const index = new Map<number, Message[]>();
  for (const message of messages) {
    if (message.reply_to == null || message.kind === "agent") continue;
    const list = index.get(message.reply_to);
    if (list) list.push(message);
    else index.set(message.reply_to, [message]);
  }
  for (const list of index.values())
    if (list.length > 1) list.sort((a, b) => a.id - b.id);
  return index;
}
/** The first reply of the message's own author (not an agent's) to it. Without `replies` it reads the room once. */
export const answerOf = (
  room: Room,
  message: Message,
  replies: ReplyIndex = replyIndex(room.messages),
): Message | undefined =>
  replies.get(message.id)?.find((answer) => answer.author === message.author);
export const canAnswer = (
  room: Room,
  message: Message,
  replies?: ReplyIndex,
): boolean =>
  !isReceiveOnlyConversation(room.id, message.thread, room.officialInboxChat) &&
  room.members.includes(room.me) &&
  message.kind === "agent" &&
  message.author === room.me &&
  !answerOf(room, message, replies);
