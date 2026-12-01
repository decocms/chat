import type { Message, Room } from "../../../shared/room";
import { ASK_OPENER } from "../../../shared/askOpener";
import type { DeviceAlerts } from "./device";
/** How a message in the open room alerts you. Each sound comes with its source on screen: a toast while you look at
 *  the app, else a browser notification ("<room> · <thread>", "<sender>: <text>"). No visible source, no sound.
 *  - Your own lines and quiet lines (@vibe's routine): nothing.
 *  - Agents and @vibe are not a person who needs you: no sound. A line of theirs for you (a mention, a reminder, a
 *    reply to you) shows without sound; your own agent's acks, progress and done posts show nothing. The exception
 *    is your own Claude's hook question (⏸/❓, waiting on you): it sounds.
 *  - The thread on screen, in a focused window: nothing (`seen`, so other tabs stay quiet too).
 *  `device` gates each output: the sound needs `sound`, a browser notification needs `notifications` and the
 *  permission. */
export function notificationPolicy(
  message: Pick<
    Message,
    | "text"
    | "kind"
    | "author"
    | "quiet"
    | "for_who"
    | "reply_to"
    | "thread"
    | "choices"
  >,
  room: Pick<Room, "me"> & {
    messages: readonly Pick<Message, "id" | "author">[];
  },
  thread: string,
  focused: boolean,
  device: DeviceAlerts & { granted: boolean },
  target: (handle: string) => string | null | undefined,
) {
  const bot = message.kind === "agent" || message.author === "ai";
  const mentioned = [
    ...message.text.matchAll(/(?:^|[\s(])@([\p{L}\p{N}._-]+)/gu),
  ].some((match) => target(match[1]) === room.me);
  const none = {
    sound: false,
    show: null as "toast" | "browser" | null,
    seen: false,
    mentioned,
  };
  if ((message.author === room.me && !bot) || message.quiet) return none;
  const ask =
    message.kind === "agent" &&
    message.author === room.me &&
    !!message.choices &&
    ASK_OPENER.test(message.text);
  const forMe =
    mentioned ||
    message.for_who === room.me ||
    room.messages.find((value) => value.id === message.reply_to)?.author ===
      room.me;
  if (bot && !ask && (message.author === room.me || !forMe)) return none;
  if (focused && message.thread === thread) return { ...none, seen: true };
  const show = focused
    ? ("toast" as const)
    : device.notifications && device.granted
      ? ("browser" as const)
      : null;
  return {
    sound: !!show && device.sound && (!bot || ask),
    show,
    seen: false,
    mentioned,
  };
}
