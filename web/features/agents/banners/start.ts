import { isSmartInboxId } from "../../../../shared/dm";
import type { AgentsResult } from "../../../../shared/schemas";
import { isGroupBook } from "../../room-scope/groupBook";
import { agentPresence } from "../model";
import type { RoomAgentState } from "../room";
import type { RoomAgentCopyKey } from "../roomCopy";

type Room = NonNullable<RoomAgentState["room"]>;

/** A room that you just made, with no thread yet: "Começando" says what is done and what comes next. */
export const roomStarts = (
  { room, thread, startDismissed }: RoomAgentState,
  account: string,
) =>
  !!room &&
  room.book.owner === account &&
  !room.book.dm &&
  // It starts ready, and it is only yours: no "convide em Equipe".
  !isSmartInboxId(room.id) &&
  !isGroupBook(room.book) &&
  !room.epics.length &&
  thread === "main" &&
  !startDismissed;

/** The room's name in the welcome, only when it adds something: a room titled with the owner's name would read
 *  "Gimenes invited you to Gimenes". */
export function welcomeRoom(room: Room | null, inviter: string) {
  const title = room?.book.title?.trim() || "";
  return title.toLowerCase() === inviter.trim().toLowerCase() ? "" : title;
}

/** How your agent is in a room that starts: the mark, the words, and `off` when you can turn it on. */
export function startAgent(
  data: AgentsResult | null,
  hasAgent: boolean | null,
  account: string,
  now: number,
): { mark: string; text: RoomAgentCopyKey; around: boolean; off: boolean } {
  const { around, on } = agentPresence(data, account, now),
    off = hasAgent !== false && !on;
  if (around) return { mark: "✓", text: "here", around, off };
  if (hasAgent === false)
    return { mark: "○", text: "connectFirst", around, off };
  return on
    ? { mark: "✻", text: "opening", around, off }
    : { mark: "○", text: "agentOff", around, off };
}
