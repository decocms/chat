// Which messages of a replica a person must not see (docs/replica.md, Invariant 4): another person's Claude's
// permission ask or question (src/privateAsk.ts: `private_to` on the server, which already leaves them out of what it
// sends), and a reply to one. A replica saved before the server filtered them can still have one: a client hides it.
// The browser's chat (web/features/chat/privacy.ts) and the CLI hub's local read (cli/replicaRead.ts) use the same
// rule. Isomorphic: no DOM, no node:.
import type { Message, Room } from "../room";

export const messageById = (
  room: Pick<Room, "messages" | "origins">,
  id: number,
): Message | undefined =>
  room.messages.find((message) => message.id === id) ||
  room.origins?.find((message) => message.id === id);
/** Another person's Claude asking its own human (a ⏸ permission ask or a ❓ question). */
export const privateAskForOther = (
  room: Pick<Room, "me">,
  message: Message | undefined,
) =>
  message?.kind === "agent" &&
  message.author !== room.me &&
  /^(⏸ Seu Claude|❓ Seu Claude)/.test(message.text || "");
/** The message, or the one it replies to, is another person's private ask. */
export function privateForOther(
  room: Pick<Room, "me" | "messages" | "origins">,
  message: Message,
): boolean {
  const parent =
    message.reply_to == null ? undefined : messageById(room, message.reply_to);
  return privateAskForOther(room, message) || privateAskForOther(room, parent);
}
