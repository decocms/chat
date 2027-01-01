import type { Room } from "../../../../shared/room";
import type { MeResult } from "../../../../shared/schemas";
import type { ChatBridge } from "../../../app/chatTypes";
import { roomAvatarVersion, roomName } from "../../room-scope/model";

/** What the room's composer asks of the chat around it. The launcher has no messages: no times, nothing that waits. */
export const launcherBridge = (
  room: Room,
  me: MeResult,
  t: ChatBridge["t"],
  locale: string,
): ChatBridge => ({
  t,
  locale,
  name: (email) => roomName(room, me, email),
  knownNames: Object.fromEntries(
    me.friends.flatMap((friend) =>
      friend.name ? [[friend.email, friend.name]] : [],
    ),
  ),
  avatarVersion: (email) => roomAvatarVersion(room, me, email),
  ago: () => "",
  hhmm: () => "",
  waiting: () => false,
});
