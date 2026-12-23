import type { ChatUnread } from "../chat-viewport/controller";
import type { ThreadWindow } from "../thread-prefetch/store";
import type { MeResult } from "../../../shared/schemas";
import type { Message, Room } from "../../../shared/room";
import { roomHasThread } from "../../../shared/call";
import { visibleChatMessages, visibleMessage } from "../chat/privacy";
import { localTimes } from "../chat/time";
import { replyIndex } from "../chat-interactive/eligibility";
import { heldByComposer, threadBody } from "../composer/asks";
import { forOtherView, privateForOther } from "../../../shared/replica/privacy";

/** Enough lines of one row for the tallest phone: it does not scroll, so the rest would only cost its first frame. */
const SCREEN_ROWS = 40;

/** The saved messages of a thread (web/features/thread-prefetch) as the loading screen draws them (SavedThread.svelte)
 *  while its room is on its way. `room` is made here, only to draw: it has your name, the members that /api/me says and
 *  these messages. It says nothing of the tasks, the doc or the files, and it is never given to the room session. */
export type SavedThread = {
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
  /** The room itself, as it will draw (`keptThread`), and what its chat and its top bar say of the thread. */
  kept?: {
    origin: Message | null;
    replyCount: number;
    tasks: { done: number; total: number } | null;
  };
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
}): SavedThread | null {
  const { room, thread } = from;
  if (!roomHasThread(room, thread) || room.book.archived || room.call?.length)
    return null;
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
    kept: {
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
    },
  };
}

export function savedThread(from: {
  me: MeResult;
  window: Pick<
    ThreadWindow,
    "account" | "room" | "thread" | "messages" | "acks"
  >;
  title?: string;
  readFrom?: number;
}): SavedThread | null {
  const { me, window, readFrom } = from,
    book = me.books.find((one) => one.id === window.room),
    members = book?.members?.split(",") ?? [];
  // Only of the account that saved it, in a room that it is in now.
  if (!book || window.account !== me.email || !members.includes(me.email))
    return null;
  const bare = {
    id: window.room,
    me: me.email,
    book: { title: book.title ?? "", ...(book.dm ? { dm: true } : {}) },
    messages: window.messages,
    acks: window.acks,
    epics: [],
    members,
    online: [],
    suggestions: [],
    typing: {},
  } as unknown as Room;
  const room: Room = {
    ...bare,
    messages: bare.messages.map((message) =>
      privateForOther(bare, message) ? forOtherView(message) : message,
    ),
  };
  const list = visibleChatMessages(room, window.thread);
  if (!list.length) return null;
  const { start: _, ...shown } = opening(room, list, readFrom);
  return {
    room,
    thread: window.thread,
    title: from.title,
    ...shown,
    more: true,
  };
}
