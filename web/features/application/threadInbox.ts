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
import { requestOf, requestOrder, type BriefingRequest } from "./briefing";

/** Where a row stands in the Inbox's one list (Pamela's v2): "Você" pinned on top, then the rows that ask something
 *  of you (requests), then the rest, newest first. */
export type InboxSection = "pinned" | "requests" | "rest";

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
  /** What it asks of you (briefing.ts requestOf): its verb in the row, its place in the list and in the briefing. */
  request: BriefingRequest | null;
  section?: InboxSection;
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
      request: requestOf(here.waits),
    });
  }
  return rows.sort(
    (a, b) => Number(a.done) - Number(b.done) || b.item.ts - a.item.ts,
  );
}

/** The rows of the requests whose thread is not loaded yet (a message for you or a thread ready to close on a later
 *  page): drawn from the wait itself, so every request has its row from the start and a page that loads later never
 *  lifts a row to the top. The thread's own row takes its place once its page is in. Not a room's main thread (no row
 *  there) and not a conversation (its row is the conversation's). */
export function waitingThreadRows(
  threads: readonly InboxThread[],
  me: MeResult | null | undefined,
): ThreadInboxRow[] {
  if (!me) return [];
  const loaded = new Set(threads.map(threadKey));
  const conversations = new Set(
    me.books
      .filter((room) => room.dm || room.group === 1)
      .map((room) => room.id),
  );
  const rows = new Map<string, ThreadInboxRow>();
  for (const wait of me.waits) {
    if (wait.thread === "main" || conversations.has(wait.book_id)) continue;
    const key = `${wait.book_id}/${wait.thread}`;
    if (loaded.has(key) || rows.has(key)) continue;
    const here = needsYouHere(me, wait.book_id, wait.thread);
    const request = requestOf(here.waits);
    if (!request) continue;
    rows.set(key, {
      kind: "thread",
      key,
      item: {
        book_id: wait.book_id,
        room: wait.room,
        thread: wait.thread,
        title: wait.topic || wait.room,
        why: ["need"],
        creator:
          request.wait.author && request.wait.author !== "ai"
            ? request.wait.author
            : null,
        creator_agent: null,
        last: null,
        ts: request.ts,
        done: false,
        status: "doing",
        tasks: { done: 0, total: 0 },
      },
      status: "doing",
      done: false,
      strong: here.count > 0,
      badge: { waits: here.waits, count: here.count },
      progress: 1,
      request,
    });
  }
  return [...rows.values()];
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
  /** What it asks of you (its main thread's waits only). */
  request: BriefingRequest | null;
  /** "Você", your own DM: pinned on top of the list (the mock), whatever it asks. */
  pinned: boolean;
  section?: InboxSection;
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
  // "Você" (your own DM) is pinned on top of the list (Pamela's v2), then the DMs you talked in.
  for (const entry of dms ? [dms.self, ...dms.talked] : []) {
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
      request: requestOf(needsYouHere(me, entry.room.id, "main").waits),
      pinned: entry.self,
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
      request: requestOf(needsYouHere(me, entry.room.id, "main").waits),
      pinned: false,
    });
  }
  return rows;
}

/** The Inbox's one list (Pamela's v2), in three parts: "Você" pinned on top; then the rows that ask something of you,
 *  in the briefing's order (briefing.ts requestOrder: your agent blocked, a one-click ok, a thread to close, a reply;
 *  the oldest first); then the rest, threads and conversations together, the latest first. The threads come in
 *  pages; in the rest, a conversation older than the oldest thread loaded waits until the threads are whole
 *  (`complete`), so a page that loads never puts rows above the ones you see. The cut is taken from the threads that
 *  came in pages, not from the ones the server pulls to the first page whatever their age (a red number). */
export function inboxListRows(
  threads: readonly ThreadInboxRow[],
  conversations: readonly ConversationRow[],
  complete: boolean,
): InboxListRow[] {
  const pinned = conversations.filter((row) => row.pinned);
  const others: InboxListRow[] = [
    ...threads,
    ...conversations.filter((row) => !row.pinned),
  ];
  const requests = others
    .filter((row) => row.request)
    .sort((a, b) => requestOrder(a.request!, b.request!));
  const restThreads = threads.filter((row) => !row.request);
  const paged = restThreads.filter((row) => !row.strong);
  // Before the first page, nothing; then down to the oldest thread loaded; all of them once the threads are whole.
  const oldest = complete
    ? -Infinity
    : threads.length
      ? Math.min(
          ...(paged.length
            ? paged
            : restThreads.length
              ? restThreads
              : threads
          ).map((row) => row.item.ts),
        )
      : Infinity;
  const at = (row: InboxListRow) =>
    row.kind === "conversation" ? row.ts : row.item.ts;
  const rest = others
    .filter(
      (row) => !row.request && (row.kind === "thread" || row.ts >= oldest),
    )
    .sort((a, b) => at(b) - at(a));
  return [
    ...pinned.map((row) => ({ ...row, section: "pinned" as const })),
    ...requests.map((row) => ({ ...row, section: "requests" as const })),
    ...rest.map((row) => ({ ...row, section: "rest" as const })),
  ];
}

/** The requests of the list, in its order: the briefing's buttons and summary. */
export const listRequests = (rows: readonly InboxListRow[]) =>
  rows
    .filter(
      (row): row is InboxListRow & { request: BriefingRequest } =>
        !!row.request,
    )
    .sort((a, b) => requestOrder(a.request, b.request));
