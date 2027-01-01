import type { ChatMessage, ChatUnread } from "../../../app/chatTypes";
import type { Room } from "../../../../shared/room";
import type { ReplyIndex } from "../../chat-interactive/eligibility";
import {
  approvedPermission,
  askAnswer,
  askDone,
  askLines,
  heldByComposer,
} from "../../composer/asks";
import { rowKey, withOutbox, type OutboxItem } from "../../composer/outbox";
import {
  answeredByReader,
  foldMessages,
  newDay,
  standaloneLines,
} from "../model";
import { optimisticReactions } from "../optimisticReactions";

/**
 * The rows of a thread, oldest first.
 * Your Claude's questions: one that waits is in the composer (AskCard), not here; an answered one is a compact
 * line (AskLine) that also says your answer, so the answer's own message is left out.
 * Your unsent messages (optimistic send, composer/outbox.ts) come last, dimmed, until the room's copy takes their
 * place: the same row (keyed by client_id), so it neither flickers nor pops in again.
 * Your reactions that wait on the room (optimisticReactions.ts) are drawn over its copy, so their chips move at once.
 */
export function threadRows(
  room: Room,
  list: readonly ChatMessage[],
  replies: ReplyIndex,
  unsent: readonly OutboxItem[],
) {
  const folded = foldMessages(
    list.filter((message) => !askAnswer(room, message, replies)),
    {
      approved: (message) => approvedPermission(room, message, replies),
      held: (message) => heldByComposer(room, message, replies),
      line: askLines(room, replies),
    },
    // A reminder with a reply or a thread keeps its own row; the others fold with the system lines around them.
    standaloneLines(room),
  );
  return optimisticReactions.apply(
    room.id,
    withOutbox(folded, unsent, room.me),
    room.me,
  );
}

/**
 * What you answered (a reaction, or your line after it in its thread, sending included): its purple mention and its
 * orange wait go (model.ts answeredByReader). Read from the thread's own rows, not the folded ones: your answer to
 * your Claude's question is a line of yours there too.
 */
export const answeredRows = (
  room: Room,
  list: ChatMessage[],
  unsent: readonly OutboxItem[],
) =>
  answeredByReader(
    optimisticReactions.apply(
      room.id,
      withOutbox(list, unsent, room.me),
      room.me,
    ),
    room.me,
  );

/** The row the "N mensagens não lidas" line goes over: the first one that holds the first unread message. */
export function unreadRow(
  rows: readonly ChatMessage[],
  unread: ChatUnread | null | undefined,
) {
  if (!unread) return -1;
  const { id } = unread;
  return rows.findIndex((row) =>
    [row, ...(row.group ?? row.system ?? row.approvals ?? [])].some(
      (member) => member.id >= id,
    ),
  );
}

/** What arrivals.ts reads of each row. An unsent row arrives as if it came right after the room's newest message when
 *  it was sent. */
export const arrivalRows = (rows: readonly ChatMessage[], me: string) =>
  rows.map((row) => ({
    id: row.outgoing ? row.outgoing.baseline + 0.5 : row.id,
    key: rowKey(row, me),
    group: row.group,
  }));

/** The rows that <Message> draws (the others are one small line: SystemLine, AskLine, AskRun, CallLine). */
export const isMessageRow = (
  room: Room,
  row: ChatMessage,
  replies: ReplyIndex,
) =>
  !row.approvals &&
  !row.system &&
  row.tag !== "call" &&
  row.tag !== "presence" &&
  !askDone(room, row, replies);

/** The message a row can follow without its own name: none after a new day or a small line. */
export const followed = (
  room: Room,
  before: ChatMessage | undefined,
  row: ChatMessage,
  replies: ReplyIndex,
): ChatMessage | undefined =>
  newDay(before, row) ||
  before?.system ||
  before?.tag === "presence" ||
  (before && askDone(room, before, replies))
    ? undefined
    : before;
