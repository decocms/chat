import type { Room } from "../../../shared/room";
import type { InboxResult } from "../../../shared/schemas";
import type { Wait, InboxMention, InboxTask } from "../../app/types";
export type RoomInboxMessage = {
  /** reply = an answer to what you sent from the Home's ask box (wait r<msg>), or a thread's news (u<thread>). */
  kind: "ask" | "claude" | "mention" | "reply";
  key: string;
  book: string;
  room: string;
  thread: string;
  topic: string | null;
  messageId: number | undefined;
  author: string;
  authorName: string | null;
  text: string;
  ts: number;
  wait?: Wait;
  mention?: InboxMention;
  /** One row per thread: every ask, mention and reply of that thread (the row shows the newest). Your Claude's
   *  questions (a/b) stay one row each: each one needs its own answer. */
  waits: Wait[];
  mentions: InboxMention[];
  /** How many messages the row stands for (1 = just itself). */
  count: number;
};
const messageId = (ref: string) => {
  const id = /^[mabr]\d+$/.test(ref) ? Number(ref.slice(1)) : NaN;
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
};
export function roomInboxModel(
  data: InboxResult,
  roomId: string,
  all: boolean,
  /** Resolved in the app, not yet sent (the Undo window): `${book_id}/${ref}`, a held @mention `${book_id}/d${msg}`. */
  hidden: readonly string[] = [],
) {
  const gone = new Set(hidden);
  const mine = <T extends { book_id: string }>(rows: readonly T[]) =>
    rows.filter((row) => all || !roomId || row.book_id === roomId);
  const shown = (wait: Wait) => !gone.has(`${wait.book_id}/${wait.ref}`);
  const waits = mine(data.waits),
    asks = waits.filter((wait) => !/^[te]/.test(wait.ref)),
    oks = waits.filter((wait) => wait.ref.startsWith("t"));
  // Your open threads: the full list (Suas threads), with the fresher copy from your waits where there is one (a
  // thread ready to close or called about by @vibe is in both).
  const fresh = new Map(
    waits
      .filter((wait) => wait.ref.startsWith("e"))
      .map((wait) => [`${wait.book_id}/${wait.ref}`, wait]),
  );
  const threads = [
    ...fresh.values(),
    ...mine(data.threads ?? []).filter(
      (wait) => !fresh.has(`${wait.book_id}/${wait.ref}`),
    ),
  ];
  const seen = new Set(
    asks.flatMap((wait) => {
      const id = messageId(wait.ref);
      return id ? [`${wait.book_id}/${id}`] : [];
    }),
  );
  const rows: RoomInboxMessage[] = [
    ...asks.filter(shown).map((wait) => ({
      // A thread's news (u) is part of its conversation, like an answer: the thread's one row.
      kind: wait.ref.startsWith("m")
        ? ("ask" as const)
        : /^[ru]/.test(wait.ref)
          ? ("reply" as const)
          : ("claude" as const),
      key: `w:${wait.book_id}:${wait.ref}`,
      book: wait.book_id,
      room: wait.room,
      thread: wait.thread,
      topic: wait.topic,
      messageId: messageId(wait.ref),
      author: wait.author,
      authorName: wait.author_name,
      text: wait.text,
      ts: wait.ts,
      wait,
      waits: [wait],
      mentions: [],
      count: 1,
    })),
    ...mine(data.mentions)
      .filter(
        (mention) =>
          !seen.has(`${mention.book_id}/${mention.msg_id}`) &&
          !gone.has(`${mention.book_id}/d${mention.msg_id}`),
      )
      .map((mention) => ({
        kind: "mention" as const,
        key: `m:${mention.book_id}:${mention.msg_id}`,
        book: mention.book_id,
        room: mention.room,
        thread: mention.thread,
        topic: null,
        messageId: mention.msg_id,
        author: mention.author,
        authorName: mention.author_name,
        text: mention.text,
        ts: mention.ts,
        mention,
        waits: [],
        mentions: [mention],
        count: 1,
      })),
  ].sort((left, right) => left.ts - right.ts);
  // One row per thread (Cecilia, thread 1866b58b: three rows of one DM thread). The asks, mentions, replies and your
  // own agent's posts of a thread are one conversation: the row is its newest message, with the count. Your Claude's
  // questions (a/b) stay apart: each one is answered by itself.
  const byThread = new Map<string, RoomInboxMessage>();
  const messages: RoomInboxMessage[] = [];
  for (const row of rows) {
    if (row.kind === "claude") {
      messages.push(row);
      continue;
    }
    const key = `${row.book}/${row.thread}`,
      older = byThread.get(key);
    if (!older) {
      const first = { ...row, key: `th:${row.book}:${row.thread}` };
      byThread.set(key, first);
      messages.push(first);
      continue;
    }
    // Rows come oldest first: this one is the newest so far, the group keeps its key.
    Object.assign(older, {
      ...row,
      key: older.key,
      wait: row.wait,
      mention: row.mention,
      waits: [...row.waits, ...older.waits],
      mentions: [...row.mentions, ...older.mentions],
      count: older.count + 1,
    });
  }
  messages.sort((left, right) => left.ts - right.ts);
  const waitingTasks = new Set(
    oks.map((wait) => `${wait.book_id}/${wait.ref.slice(1)}`),
  );
  const groups = new Map<
    string,
    {
      room: string;
      bookId: string;
      epicId: string;
      epic: string | null;
      first: InboxTask;
      tasks: InboxTask[];
    }
  >();
  for (const task of mine(data.tasks)) {
    if (waitingTasks.has(`${task.book_id}/${task.task_id}`)) continue;
    const key = `${task.book_id}/${task.epic_id}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        room: task.room,
        bookId: task.book_id,
        epicId: task.epic_id,
        epic: task.epic,
        first: task,
        tasks: [],
      };
      groups.set(key, group);
    }
    group.tasks.push(task);
  }
  return { messages, oks, threads, groups: [...groups.values()] };
}
/** "Pra fazer" (Gimenes, 04/12: notification = unread): what waits on you to act, apart from what is unread for you
 *  (the red number): a task in review, your Claude's question (a, b), and a thread of yours ready to close or called
 *  about (e). Each has its ✓ Feito (or Marcar como feita) in the row. Its number is only on its chip in the Inbox. */
export const inboxToDo = (row: {
  kind: string;
  open?: { ready?: boolean; stale?: boolean } | null;
}) =>
  row.kind === "review" ||
  row.kind === "claude" ||
  (row.kind === "thread" && (!!row.open?.ready || !!row.open?.stale));
export function inboxTopic(
  item: RoomInboxMessage,
  room: Room | null,
): string | null {
  return (
    item.topic ||
    (item.thread === "main"
      ? null
      : room?.id === item.book
        ? (room.epics.find((epic) => epic.id === item.thread)?.title ?? "")
        : "")
  );
}
/** One line of a message for the Inbox: no Markdown marks, no line breaks. */
export function inboxPreview(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|\*|_|~~|`)(.+?)\1/g, "$2")
    .replace(/\s*\n+\s*/g, " · ")
    .trim();
}
/** The asks "Resolve all" takes: in this scope, not already resolved in the app. */
export function inboxAsks(
  messages: readonly RoomInboxMessage[],
  hidden: readonly string[],
) {
  const gone = new Set(hidden);
  return messages.flatMap((message) =>
    message.waits.filter(
      (wait) =>
        wait.ref.startsWith("m") && !gone.has(`${wait.book_id}/${wait.ref}`),
    ),
  );
}
/** What a ✓ cleared: a wait, or a held @mention as d<message id>; with `thread`, the thread's older messages too
 *  (the server's /api/waits/resolve, src/resolveWaits.ts). */
export type InboxCleared = { book_id: string; ref: string; thread?: string };
const clearedId = (ref: string) => {
  const id = /^[mabrd]\d+$/.test(ref) ? Number(ref.slice(1)) : NaN;
  return Number.isSafeInteger(id) ? id : undefined;
};
/** The Inbox's copy without what the server just cleared, as the server clears it: the app drops its hidden keys once
 *  the server said ok, and a copy read before that brought the rows back (an ask's held @mention, an older message of
 *  the thread) until the next read (Valls, 2/12). */
export function pruneResolved(
  data: InboxResult,
  cleared: readonly InboxCleared[],
): InboxResult {
  if (!cleared.length) return data;
  const exact = new Set(cleared.map((item) => `${item.book_id}/${item.ref}`));
  // An ask (m<id>) takes its held @mention too.
  for (const item of cleared)
    if (item.ref.startsWith("m"))
      exact.add(`${item.book_id}/d${item.ref.slice(1)}`);
  const upto = new Map<string, number>();
  for (const item of cleared) {
    const id = clearedId(item.ref);
    if (!item.thread || id === undefined || !/^[mrd]/.test(item.ref)) continue;
    const key = `${item.book_id}/${item.thread}`;
    upto.set(key, Math.max(upto.get(key) ?? 0, id));
  }
  const swept = (book: string, thread: string, id: number | undefined) =>
    id !== undefined && id <= (upto.get(`${book}/${thread}`) ?? -1);
  const waits = data.waits.filter(
    (wait) =>
      !exact.has(`${wait.book_id}/${wait.ref}`) &&
      !(
        /^[mr]/.test(wait.ref) &&
        swept(wait.book_id, wait.thread, clearedId(wait.ref))
      ),
  );
  const mentions = data.mentions.filter(
    (mention) =>
      !exact.has(`${mention.book_id}/d${mention.msg_id}`) &&
      !swept(mention.book_id, mention.thread, mention.msg_id),
  );
  return waits.length === data.waits.length &&
    mentions.length === data.mentions.length
    ? data
    : { ...data, waits, mentions };
}
/** The message an open Inbox item scrolls to: the one it opened on. A thread's row moves to its newest message as the
 *  thread goes on (one row per thread), and following it scrolled the open thread back down to each new message while
 *  you read up (França). Another item is another workspace (HomeDesk's {#key}), with its own. */
export const openedFocus = (
  opened: number | undefined,
  next: number | undefined,
) => opened ?? next;
