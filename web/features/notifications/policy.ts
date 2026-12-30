import type { Message, Room } from "../../../shared/room";
import { mentionTags, mentionsRoom } from "../../../shared/refs";
import { mentionLinks } from "../../../shared/inline";
import type { DeviceAlerts } from "./device";
/** When a message in the open room alerts you: only a message addressed to you, as the server's push
 *  (shared/threadForYou.ts unreadWaitTargets): it @mentions you (also your own agent's) or the room (@room), replies to a message you
 *  wrote, is a reminder for you, or is a person's message in a DM. Any other line (in a thread you took part in, your
 *  agent's routine line) is only bold. `device` gates each output: the chime needs `sound`, a browser notification
 *  needs `notifications`. */
export function notificationPolicy(
  message: Pick<
    Message,
    "text" | "kind" | "author" | "quiet" | "for_who" | "reply_to" | "thread"
  >,
  room: Pick<Room, "me" | "uids"> & {
    book?: { dm?: boolean | null };
    messages: readonly Pick<Message, "id" | "author" | "kind">[];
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
  // A reminder's recipient takes precedence over mentions in its text.
  if (
    (message.author === room.me && !bot) ||
    message.quiet ||
    (message.for_who && message.for_who !== room.me)
  )
    return { chime: false, browser: false, mentioned };
  const replied = message.reply_to
    ? room.messages.find((value) => value.id === message.reply_to)
    : undefined;
  const repliesToMe = !!replied && replied.author === room.me && !replied.kind;
  const direct = mentioned || repliesToMe || mentionsRoom(message.text ?? "");
  if (!direct && message.for_who !== room.me && !(room.book?.dm && !bot))
    return { chime: false, browser: false, mentioned };
  const alert = hidden || message.thread !== thread || direct;
  return {
    chime: alert && device.sound,
    browser: alert && hidden && device.notifications,
    mentioned,
  };
}
