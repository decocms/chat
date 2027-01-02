import type { Facts } from "../../../../shared/state/types";
import { roomRows } from "../../../../shared/state/select";
import type { Room } from "../../../../shared/room";
import type { MeResult } from "../../../../shared/schemas";
import type { HomeLanguage } from "../../home/copy";
import { conversationEntries, roomIcon, rowTitle } from "../../home/model";
import { dmPeer, roomAvatarVersion } from "../../room-scope/model";

/** The other rooms in the map's row, the newest first. */
const ROOMS = 12;

/** The map is closed: no room is counted. */
export const NO_ROOMS: ReturnType<typeof mapRooms> = [];

/** The other rooms that the map goes to, and what each one shows: a group's faces, a person, or the room's icon. */
export function mapRooms(
  facts: Facts,
  me: MeResult | null,
  here: string,
  lang: HomeLanguage,
) {
  const conversations = conversationEntries(me);
  return roomRows(facts, "all")
    .filter((row) => row.room.id !== here)
    .slice(0, ROOMS)
    .map(({ room, red }) => {
      const entry = conversations.get(room.id);
      return {
        id: room.id,
        name: rowTitle(room, entry, lang),
        red,
        icon: roomIcon(room),
        people: entry && "group" in entry ? entry.group.others : null,
        person: entry && "dm" in entry ? entry.dm : null,
      };
    });
}

/** The other people of a group conversation. */
export const groupFaces = (room: Room, me: MeResult | null) =>
  room.members
    .filter((email) => email !== room.me)
    .map((email) => ({ email, version: roomAvatarVersion(room, me, email) }));

/** The other person of a DM, with their picture; null in a room. */
export function peerFace(room: Room, me: MeResult | null) {
  const email = dmPeer(room);
  return email ? { email, version: roomAvatarVersion(room, me, email) } : null;
}
