// The Inbox's list (Gimenes, mock inbox-ux "Proposta"): every thread that is for you in your rooms, as the room
// sidebar's "Pra você" draws it (room-sidebar/InboxList.svelte), with the room's name. Open threads only, the latest
// first (no done section, Gimenes). The red number is the room's: /api/me's waits and counts for that thread
// (waits/model.ts needsYouHere), so it clears here and in the room when the thread is read. Pure.
import type { InboxThread, MeResult } from "../../../shared/schemas";
import type { EpicStatus } from "../../../shared/room";
import { epicStatus } from "../../../shared/epicStatus";
import { needsYouHere } from "../waits/model";
import type { StateBadgeInput } from "../waits/badge";
import {
  dmEntries,
  groupEntries,
  unreadCount,
  type DmEntry,
  type GroupEntry,
} from "../home/model";
import { dmInbox, type InboxPreviewWho } from "../room-sidebar/inbox";

export type ThreadInboxRow = {
  kind: "thread";
  /** `${book_id}/${thread}`: one row per thread. */
  key: string;
  item: InboxThread;
  status: Exclude<EpicStatus, "dismissed">;
  done: boolean;
  /** Unread for you (a u wait): bold, and the red number. */
  strong: boolean;
  badge: StateBadgeInput | null;
  /** Tasks done / total; no tasks = full, as the room (room-sidebar/inbox.ts inboxProgress). */
  progress: number;
};

export const threadKey = (item: Pick<InboxThread, "book_id" | "thread">) =>
  `${item.book_id}/${item.thread}`;

/** The rows, in the room's order (room-sidebar/inbox.ts inboxOrder): open first, then done; the latest first. */
export function threadInboxRows(
  threads: readonly InboxThread[],
  me: Pick<MeResult, "waits" | "counts"> | null | undefined,
): ThreadInboxRow[] {
  const seen = new Set<string>();
  const rows: ThreadInboxRow[] = [];
  for (const item of threads) {
    const key = threadKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    const status = epicStatus({
      status: item.status as EpicStatus,
      done: item.done,
    }) as ThreadInboxRow["status"];
    const done = item.done || status === "done";
    // The Inbox lists open threads only (Gimenes: no done section).
    if (done) continue;
    const here = needsYouHere(me, item.book_id, item.thread);
    rows.push({
      kind: "thread",
      key,
      item,
      status,
      done,
      strong: !done && here.count > 0,
      // As the room's row: a done thread has no badge; an open one shows what waits on you there.
      badge: done ? null : { waits: here.waits, count: here.count },
      progress: item.tasks.total ? item.tasks.done / item.tasks.total : 1,
    });
  }
  return rows.sort(
    (a, b) => Number(a.done) - Number(b.done) || b.item.ts - a.item.ts,
  );
}

/** The Inbox's one number: the open threads unread for you (1 each), as the tray counts them. */
export const threadInboxUnread = (rows: readonly ThreadInboxRow[]) =>
  rows.filter((row) => row.strong).length;

/** The rooms with a thread unread for you that mentions you: the phone's "Todas" shows "@" on them. */
export const mentionedRooms = (rows: readonly ThreadInboxRow[]) =>
  new Set(
    rows
      .filter((row) => row.strong && row.item.why.includes("mentioned"))
      .map((row) => row.item.book_id),
  );

/** A conversation in the Inbox's one list (Pamela's v2): a DM, yours ("Você"), or a group conversation. It opens
 *  beside the list on its main thread, so its key is the open room's (`${roomId}/main`). */
export type ConversationRow = {
  kind: "conversation";
  key: string;
  roomId: string;
  /** Its last activity (the room's updated_at): its place in the list. */
  ts: number;
  done: false;
  title: string;
  dm: DmEntry | null;
  group: GroupEntry | null;
  strong: boolean;
  preview: { text: string; who: InboxPreviewWho } | null;
  badge: StateBadgeInput | null;
};
/** One row of the Inbox: a thread that is for you, or a conversation. */
export type InboxListRow = ThreadInboxRow | ConversationRow;

/** Your conversations as rows: the DMs you talked in and your group conversations. */
export function conversationRows(
  me: MeResult | null | undefined,
  seen: Readonly<Record<string, number>>,
): ConversationRow[] {
  if (!me) return [];
  const dms = dmEntries(me);
  const rows: ConversationRow[] = [];
  // "Você" (your own DM) keeps its fixed row in the DM column: the list is what others and your rooms bring.
  for (const entry of dms?.talked ?? []) {
    const title = entry.name;
    const line = dmInbox(
      entry.room,
      me.email,
      title,
      needsYouHere(me, entry.room.id),
      unreadCount(entry.room, seen[entry.room.id] ?? 0),
    );
    rows.push({
      kind: "conversation",
      key: `${entry.room.id}/main`,
      roomId: entry.room.id,
      ts: entry.room.updated_at ?? 0,
      done: false,
      title,
      dm: entry,
      group: null,
      strong: line.strong,
      preview: line.preview,
      badge: line.badge,
    });
  }
  for (const entry of groupEntries(me)) {
    const title =
      entry.room.title || entry.others.map((person) => person.name).join(", ");
    const line = dmInbox(
      entry.room,
      me.email,
      title,
      needsYouHere(me, entry.room.id),
      unreadCount(entry.room, seen[entry.room.id] ?? 0),
      true,
    );
    rows.push({
      kind: "conversation",
      key: `${entry.room.id}/main`,
      roomId: entry.room.id,
      ts: entry.room.updated_at ?? 0,
      done: false,
      title,
      dm: null,
      group: entry,
      strong: line.strong,
      preview: line.preview,
      badge: line.badge,
    });
  }
  return rows;
}

/** The Inbox's one list (Pamela's v2): the threads that are for you and your conversations, the latest first. The
 *  threads come in pages; a conversation older than the oldest thread loaded waits until the threads are whole
 *  (`complete`), so a page that loads never puts rows above the ones you see. */
export function inboxListRows(
  threads: readonly ThreadInboxRow[],
  conversations: readonly ConversationRow[],
  complete: boolean,
): InboxListRow[] {
  // Before the first page, nothing; then down to the oldest thread loaded; all of them once the threads are whole.
  const oldest = complete
    ? -Infinity
    : threads.length
      ? Math.min(...threads.map((row) => row.item.ts))
      : Infinity;
  const rows: InboxListRow[] = [
    ...threads,
    ...conversations.filter((row) => row.ts >= oldest),
  ];
  const at = (row: InboxListRow) =>
    row.kind === "conversation" ? row.ts : row.item.ts;
  return rows.sort((a, b) => at(b) - at(a));
}
