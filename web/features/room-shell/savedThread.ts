import type { ChatUnread } from "../chat-viewport/controller";
import type { ThreadWindow } from "../thread-prefetch/store";
import type { MeResult } from "../../../shared/schemas";
import type { Message, Room } from "../../../shared/room";
import { visibleChatMessages } from "../chat/privacy";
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
};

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
  const theirs = (message: Message) =>
    message.author !== me.email || message.kind === "agent";
  const first =
    readFrom === undefined
      ? -1
      : list.findIndex((message) => message.id > readFrom && theirs(message));
  const start = Math.max(
    0,
    first < 0
      ? list.length - SCREEN_ROWS
      : Math.min(list.length - SCREEN_ROWS, first - 3),
  );
  return {
    room,
    thread: window.thread,
    title: from.title,
    list: list.slice(start),
    previous: list[start - 1],
    unread:
      first < 0
        ? null
        : {
            id: list[first]!.id,
            count: list.slice(first).filter(theirs).length,
          },
  };
}
