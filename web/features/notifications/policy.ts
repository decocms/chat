import type { Message, Room } from "../../../shared/room";
import { mentionTags } from "../../../shared/refs";
import { mentionLinks } from "../../../shared/inline";
import type { DeviceAlerts } from "./device";
/** When a message alerts you. `device` gates each output: the chime needs `sound`, a browser notification needs `notifications`.
 *  `unread`: it alerts you from another conversation of the open room, whatever the device: the room makes it unread for
 *  you too (src/book.ts unreadWaits), so its red number shows with the chime. */
export function notificationPolicy(
  message: Pick<
    Message,
    "text" | "kind" | "author" | "quiet" | "for_who" | "reply_to" | "thread"
  >,
  room: Pick<Room, "me" | "uids"> & {
    messages: readonly Pick<Message, "id" | "author">[];
  },
  thread: string,
  hidden: boolean,
  device: DeviceAlerts,
  target: (handle: string) => string | null | undefined,
) {
  const bot = message.kind === "agent" || message.author === "ai";
  // A mention is stored as a link to the person's uid (`[@label](…/u/<uid>)`); a plain @tag is an older message.
  const uid = room.uids?.[room.me];
  const mentioned =
    (!!uid &&
      mentionLinks(
        message.text ?? "",
        typeof location !== "undefined" ? location.href : undefined,
      ).some((link) => link.kind === "person" && link.id === uid)) ||
    mentionTags(message.text ?? "").some((tag) => target(tag) === room.me);
  if ((message.author === room.me && !bot) || message.quiet)
    return { chime: false, browser: false, unread: false, mentioned };
  if (
    bot &&
    message.author !== room.me &&
    !mentioned &&
    message.for_who !== room.me &&
    room.messages.find((value) => value.id === message.reply_to)?.author !==
      room.me
  )
    return { chime: false, browser: false, unread: false, mentioned };
  const alert = hidden || message.thread !== thread || mentioned;
  return {
    chime: alert && device.sound,
    browser: alert && hidden && device.notifications,
    unread: message.thread !== thread,
    mentioned,
  };
}
