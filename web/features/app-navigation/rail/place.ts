import { isDmId, isSmartInboxId } from "../../../../shared/dm";
import { roomRows } from "../../../../shared/state/select";
import type { Facts } from "../../../../shared/state/types";
import type { MeResult } from "../../../../shared/schemas";
import { conversationEntries, dmIds, isGroupRoom } from "../../home/model";

/** The cube is the current place: a DM belongs to your home, and the smart Inbox (everyone, 2026-12-15) is the cube's
 *  own place. */
export function atHome(
  me: MeResult | null,
  roomId: string | null,
  smart: boolean,
) {
  return (
    !roomId ||
    (smart && isSmartInboxId(roomId)) ||
    dmIds(me).has(roomId) ||
    isDmId(roomId) ||
    isGroupRoom(me, roomId)
  );
}

/** An agent works in any of your rooms: the rooms' busy_until, the same signal as each room tile's turning ✻
 *  (personal's clock ticks `now` when the earliest one ends). */
export const agentsWorking = (me: MeResult | null, now: number) =>
  !!me?.books.some((room) => (room.busy_until ?? 0) > now);

/** Desktop: the DMs with something new sit under Home, a picture with its red number each (like Discord): the unread
 *  rows of the DM list, in its order, but the open one. */
export function freshDms(
  me: MeResult | null,
  facts: Facts,
  roomId: string | null,
) {
  const entries = conversationEntries(me);
  return roomRows(facts, "dms").flatMap((row) => {
    const entry = entries.get(row.room.id);
    return row.unread && row.room.id !== roomId && entry && "dm" in entry
      ? [{ row, entry: entry.dm }]
      : [];
  });
}
