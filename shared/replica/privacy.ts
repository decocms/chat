// Which messages of a replica a person must not see (docs/replica.md, Invariant 4): another person's Claude's
// permission ask or question (src/privateAsk.ts: `private_to` on the server, which already leaves them out of what it
// sends), and a reply to one. A replica saved before the server filtered them can still have one: a client hides it.
// The browser's chat (web/features/chat/privacy.ts) and the CLI hub's local read (cli/replicaRead.ts) use the same
// rule. Isomorphic: no DOM, no node:.
import type { Message, Room } from "../room";
import { flatPeople } from "../inline/flatten";

const positions = new WeakMap<
  readonly Message[],
  { length: number; at: Map<number, number> }
>();
/** The first message with this id in `list`, like `list.find`, in O(1): one id → position map per array. Each hit is
 * checked and a miss after the array changed length rebuilds the map, so an array changed in place never answers
 * stale. ponytail: an id written in place over another at the same length is missed until the length changes. */
export const lineById = (
  list: readonly Message[] | undefined,
  id: number,
): Message | undefined => {
  if (!list) return undefined;
  let index = positions.get(list);
  let at = index?.at.get(id);
  if (at === undefined ? index?.length !== list.length : list[at]?.id !== id) {
    index = { length: list.length, at: new Map() };
    list.forEach((m, i) => index!.at.has(m.id) || index!.at.set(m.id, i));
    positions.set(list, index);
    at = index.at.get(id);
  }
  return at === undefined ? undefined : list[at];
};
export const messageById = (
  room: Pick<Room, "messages" | "origins">,
  id: number,
): Message | undefined =>
  lineById(room.messages, id) || lineById(room.origins, id);
/** Another person's Claude asking its own human (a ⏸ permission ask or a ❓ question). */
export const privateAskForOther = (
  room: Pick<Room, "me">,
  message: Message | undefined,
) =>
  message?.kind === "agent" &&
  message.author !== room.me &&
  /^(⏸ Seu Claude|❓ Seu Claude)/.test(message.text || ""); // raw-text: the hook's opener prefix: a link never starts an ask
/** How another person's private ask (or a reply to one) is kept: no person's mention link (an id) and no names of the
 *  people it mentions (refs plan, revision 10). Its agents' links stay as stored, so whoever reads the copy names each
 *  agent by its id under its current name (the roster, roster_removed included: flatText or relabelLinks with names),
 *  never under the label it had when it was posted. */
export const forOtherView = (message: Message): Message => ({
  ...message,
  text: flatPeople(message.text),
  ...(message.refs ? { refs: { ...message.refs, people: [] } } : {}),
});
/** The message, or the one it replies to, is another person's private ask. */
export function privateForOther(
  room: Pick<Room, "me" | "messages" | "origins">,
  message: Message,
): boolean {
  const parent =
    message.reply_to == null ? undefined : messageById(room, message.reply_to);
  return privateAskForOther(room, message) || privateAskForOther(room, parent);
}
