// The Inbox's list (Gimenes, Inbox v3): every thread that is for you in your rooms, as the room sidebar's "Pra você"
// draws it (room-sidebar/InboxList.svelte), with the room's name. Open threads only, the latest
// first (no done section, Gimenes). The red number is the room's: /api/me's waits and counts for that thread
// (the state module's `badge`, shared/state/select.ts), so it clears here and in the room when the thread is read. Pure.
import type { InboxThread, MeResult } from "../../../shared/schemas";
import type { EpicStatus } from "../../../shared/room";
import { epicStatus } from "../../../shared/epicStatus";
import { threadRows } from "../../../shared/state/select";
import { listCounts, type ListRowFacts } from "../list-pills/model";
import type { Facts, Scope } from "../../../shared/state/types";
import type { StateBadgeInput } from "../waits/badge";
import {
  inboxAsk,
  PRIORITY_RANK,
  waitAsk,
  type InboxAsk,
} from "../room-sidebar/threadAsk";

export type ThreadInboxRow = {
  /** `${book_id}/${thread}`: one row per thread. */
  key: string;
  item: InboxThread;
  status: Exclude<EpicStatus, "dismissed">;
  done: boolean;
  /** Its state and tasks are the thread's own. False: a row made from a wait before its page came (shared/state/facts.ts
   *  waitHead, src/forYou.ts gapThreads), which has no opener and only a placeholder state. */
  known: boolean;
  /** Bold: new since you read it, or a red number (shared/state/select.ts threadBold, as every list). */
  strong: boolean;
  badge: StateBadgeInput | null;
  /** What waits on you there (the "Esperam por você" part of the list), or null: you only follow it. */
  ask: InboxAsk | null;
};

export const threadKey = (item: Pick<InboxThread, "book_id" | "thread">) =>
  `${item.book_id}/${item.thread}`;

/** The rows of every list of threads (Gimenes, df22340d msg 3491: the same rows on a computer and on a phone): the
 *  Inbox (Conversas, the phone's Threads tab, the Home's list and the page beside it) and a pinned room's list. They
 *  come from the state module's one thread map (shared/state/select.ts `threadRows`), so a thread has the same head,
 *  number, bold and asks in each list, and what you did a moment ago (an alert, a dismissal, done) is in each one.
 *  `listed`: the threads that the list's own pages have (the Inbox's paged list), or null for every thread of the
 *  scope that a page has. A thread that asks you something is always in. Newest first, as the pages. */
export function inboxThreadRows(
  facts: Facts,
  scope: Scope,
  listed: ReadonlySet<string> | null,
  level: MeResult["notification_level"] | undefined,
): ThreadInboxRow[] {
  return threadRows(facts, scope)
    .filter(
      (row) =>
        !listed ||
        listed.has(row.key) ||
        row.asks.some((wait) => waitAsk(wait)),
    )
    .map((row): ThreadInboxRow => ({
      key: row.key,
      item: row.head,
      status: epicStatus({
        status: row.head.status as EpicStatus,
        done: row.head.done,
      }) as ThreadInboxRow["status"],
      done: false,
      known: row.head.creator !== null || row.head.tasks.total > 0,
      strong: row.unread,
      badge: {
        waits: row.asks,
        count: row.red,
        level: level ?? "mentions",
        news: row.unread,
      },
      ask: inboxAsk(row.asks),
    }))
    .sort((a, b) => b.item.ts - a.item.ts);
}

/** A thread row's facts for the list's pills (list-pills/model.ts): unread when bold (new since you read it, or a red
 *  number), waiting on you when it asks you something, open when not done. */
export const threadFacts = (row: ThreadInboxRow): ListRowFacts => ({
  at: row.item.ts,
  unread: row.strong || (row.badge?.count ?? 0) > 0,
  waitsOnYou: !!row.ask,
  open: !row.done && !row.item.done,
});

/** The numbers of the Inbox's pills (Não lidas, Esperando você): its thread rows and its DM rows, as Pra você lists
 *  them (open threads only). */
export const inboxCounts = (
  threads: readonly ThreadInboxRow[],
  conversations: readonly ListRowFacts[],
) =>
  listCounts(
    [...threads.filter((row) => !row.done).map(threadFacts), ...conversations],
    (one) => one,
  );

/** The list in its two parts: what waits on you (the most urgent first, then the newest), then what you only follow
 *  (you wrote, opened or were mentioned there, or your agent spoke: newest first, as before). */
export function inboxSections<T extends Pick<ThreadInboxRow, "ask">>(
  rows: readonly T[],
) {
  const waiting = rows
    .map((row, index) => ({ row, index }))
    .filter((entry) => entry.row.ask)
    .sort(
      (a, b) =>
        PRIORITY_RANK[a.row.ask!.priority] -
          PRIORITY_RANK[b.row.ask!.priority] || a.index - b.index,
    )
    .map((entry) => entry.row);
  return { waiting, following: rows.filter((row) => !row.ask) };
}

/** The row open beside the list and the place it had when it opened. */
export type OpenPlace = { key: string; index: number } | null;

/** The open row keeps the place it was drawn at when it opened, until another one opens (as the room's list,
 *  room-sidebar/inbox.ts heldPlace): a new message in it would move it to the top while you read it.
 *  `drawn` is the list's order as last drawn (key → index). Nothing open, or a row not drawn yet: none. */
export function openPlace(
  held: OpenPlace,
  open: string | null,
  drawn: ReadonlyMap<string, number>,
): OpenPlace {
  if (!open) return null;
  if (held?.key === open) return held;
  const index = drawn.get(open);
  return index === undefined ? null : { key: open, index };
}

/** The lines with the open one at its held place (openPlace). */
export function keepOpen<T extends { key: string }>(
  lines: readonly T[],
  held: OpenPlace,
): T[] {
  const line = held && lines.find((one) => one.key === held.key);
  if (!held || !line) return [...lines];
  const out = lines.filter((one) => one.key !== held.key);
  out.splice(Math.min(held.index, out.length), 0, line);
  return out;
}

/** Where a row opens: its thread, by the one open rule (chat-viewport): at what you last read, under the unread
 *  line, else at the end. Never at the message that asks you (Gimenes, deco.chat df22340d msg 3748). */
/** Where a row opens: the thread, as every open (at what you last read). A task of yours in review opens at the
 *  agent's message that asks for the ok, lit (Pamela, deco.chat thread 3bf05c29). */
export const inboxTarget = (
  row: Pick<ThreadInboxRow, "item"> & { ask?: ThreadInboxRow["ask"] },
) => ({
  roomId: row.item.book_id,
  thread: row.item.thread,
  ...(row.ask?.kind === "review" && row.ask.messageId
    ? { messageId: row.ask.messageId }
    : {}),
});

/** The rooms with a thread unread for you that mentions you: the phone's "Todas" shows "@" on them. */
export const mentionedRooms = (rows: readonly ThreadInboxRow[]) =>
  new Set(
    rows
      .filter(
        (row) =>
          (row.badge?.count ?? 0) > 0 && row.item.why.includes("mentioned"),
      )
      .map((row) => row.item.book_id),
  );
