import {
  lacksNews,
  type ChatUnread,
  type NewestKnown,
} from "../chat-viewport/controller";
import type { Message, Room } from "../../../shared/room";
import { roomHasThread } from "../../../shared/call";
import { visibleChatMessages, visibleMessage } from "../chat/privacy";
import { localTimes } from "../chat/time";
import { replyIndex } from "../chat-interactive/eligibility";
import { heldByComposer, threadBody } from "../composer/asks";

/** Enough lines of one row for the tallest phone: it does not scroll, so the rest would only cost its first frame. */
const SCREEN_ROWS = 40;

/** A thread of a room that is on this phone, as the picture that slides in draws it (KeptThread.svelte). `room` is the
 *  room's own copy. */
export type KeptThread = {
  room: Room;
  thread: string;
  title: string | undefined;
  list: Message[];
  /** The message before `list`: the first row's name and day are drawn as in the room. */
  previous: Message | undefined;
  /** Where the room will open: at its first unread message, else at the end (chat-viewport/controller.ts). */
  unread: ChatUnread | null;
  /** The thread has messages before these. */
  more: boolean;
  /** What the room's chat and its top bar say of the thread. */
  origin: Message | null;
  replyCount: number;
  tasks: { done: number; total: number } | null;
};

/** The part of a thread that a phone draws first, and where it opens. */
function opening(room: Room, all: Message[], readFrom: number | undefined) {
  const theirs = (message: Message) =>
    message.author !== room.me || message.kind === "agent";
  const first =
    readFrom === undefined
      ? -1
      : all.findIndex((message) => message.id > readFrom && theirs(message));
  const start = Math.max(
    0,
    first < 0
      ? all.length - SCREEN_ROWS
      : Math.min(all.length - SCREEN_ROWS, first - 3),
  );
  return {
    start,
    list: all.slice(start),
    previous: all[start - 1],
    unread:
      first < 0
        ? null
        : {
            id: all[first]!.id,
            count: all.slice(first).filter(theirs).length,
          },
  };
}

/** A thread of a room that is on this phone, for the picture that slides in while the room is still being built
 *  (application/services.ts `pagePreview`). Null when its first screen has a part that the picture does not draw: then
 *  the page slides once it is built, as before. */
export function keptThread(from: {
  room: Room;
  thread: string;
  readFrom?: number;
  /** The newest messages that the account knows. Undefined: the room is open, so its copy is the newest. */
  newest?: NewestKnown;
}): KeptThread | null {
  const { room, thread } = from;
  if (!roomHasThread(room, thread) || room.book.archived || room.call?.length)
    return null;
  // The page shows loading rows until its new messages come.
  if (lacksNews(room, thread, from.readFrom, from.newest)) return null;
  const replies = replyIndex(room.messages),
    visible = visibleChatMessages(room, thread);
  // A question in the composer's place.
  if (visible.some((message) => heldByComposer(room, message, replies)))
    return null;
  const list = threadBody(room, visible, replies);
  if (!list.length) return null;
  const epic = room.epics.find((one) => one.id === thread),
    source = epic?.from_msg;
  const { start, ...shown } = opening(room, list, from.readFrom);
  return {
    room,
    thread,
    title: epic ? localTimes(epic.title) : undefined,
    ...shown,
    more: start > 0 || !(room.complete || room.full?.includes(thread)),
    origin:
      (source &&
        room.messages.find(
          (message) => message.id === source && visibleMessage(room, message),
        )) ||
      null,
    replyCount: room.counts
      ? (room.counts[thread] ?? 0) +
        visible.filter((message) => message.id > (room.countsAt ?? 0)).length
      : visible.length,
    tasks: epic?.tasks.length
      ? {
          done: epic.tasks.filter((task) => task.done).length,
          total: epic.tasks.length,
        }
      : null,
  };
}
