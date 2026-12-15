// The Inbox's list (Gimenes, Inbox v3): every thread that is for you in your rooms, as the room sidebar's "Pra você"
// draws it (room-sidebar/InboxList.svelte), with the room's name. Open threads only, the latest
// first (no done section, Gimenes). The red number is the room's: /api/me's waits and counts for that thread
// (waits/model.ts needsYouHere), so it clears here and in the room when the thread is read. Pure.
import type { InboxThread, MeResult } from "../../../shared/schemas";
import type { EpicStatus } from "../../../shared/room";
import { epicStatus } from "../../../shared/epicStatus";
import { needsYouHere } from "../waits/model";
import { isSmartInboxId } from "../../../shared/dm";
import type { StateBadgeInput } from "../waits/badge";

export type ThreadInboxRow = {
  /** `${book_id}/${thread}`: one row per thread. */
  key: string;
  item: InboxThread;
  status: Exclude<EpicStatus, "dismissed">;
  done: boolean;
  /** Unread for you (a u wait): bold, and the red number. */
  strong: boolean;
  badge: StateBadgeInput | null;
};

export const threadKey = (item: Pick<InboxThread, "book_id" | "thread">) =>
  `${item.book_id}/${item.thread}`;

/** The rows, in the room's order (room-sidebar/inbox.ts inboxOrder): open first, then done; the latest first.
 *  `activity`: what an alert told of a moment ago, by thread key (personal.ts `state.activity`): that thread sorts as
 *  at least that new, with its red number, before the Inbox's next read has it. */
export function threadInboxRows(
  threads: readonly InboxThread[],
  me: Pick<MeResult, "waits" | "counts"> | null | undefined,
  activity: Readonly<Record<string, number>> = {},
): ThreadInboxRow[] {
  const seen = new Set<string>();
  const rows: ThreadInboxRow[] = [];
  for (const read of threads) {
    // The smart Inbox's own threads are not "for you" elsewhere: it is where you read the others.
    if (isSmartInboxId(read.book_id)) continue;
    const key = threadKey(read);
    // Its time too ("agora"), not only its place. Max: a read without it yet cannot move it back down.
    const at = activity[key];
    const item = at !== undefined && at > read.ts ? { ...read, ts: at } : read;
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
      key,
      item,
      status,
      done,
      strong: !done && here.count > 0,
      // As the room's row: a done thread has no badge; an open one shows what waits on you there.
      badge: done ? null : { waits: here.waits, count: here.count },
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

/** A room's row in the smart Inbox's Conversas (flag smart_inbox, approved mock v5): a room among the threads, with
 *  its own icon only, its last line, and its red number. A click opens the room. */
export type ConversaRoom = {
  /** `${room id}/main`, the key its main thread would have. */
  key: string;
  id: string;
  title: string;
  icon: string | null;
  ts: number;
  preview: string;
  strong: boolean;
  badge: StateBadgeInput | null;
  busy: boolean;
};

/** The rooms of Conversas: rooms only (no DM, no group conversation, no smart Inbox), minus a room whose main thread
 *  is already a thread row (`keys`), the latest first. `line` is the room's last line (home/model.ts lastLine). */
export function conversaRooms(
  me: MeResult | null | undefined,
  keys: ReadonlySet<string>,
  rooms: readonly {
    id: string;
    title: string;
    icon: string | null;
    ts: number;
    line: string;
    unread: number | "dot" | null;
    conversation: boolean;
    busy: boolean;
  }[],
): ConversaRoom[] {
  return rooms
    .filter((room) => !room.conversation && !keys.has(`${room.id}/main`))
    .map((room) => {
      const here = needsYouHere(me, room.id);
      return {
        key: `${room.id}/main`,
        id: room.id,
        title: room.title,
        icon: room.icon,
        ts: room.ts,
        preview: room.line,
        strong: here.count > 0 || !!room.unread,
        badge: {
          waits: here.waits,
          count: here.count,
          unread: room.unread,
        },
        busy: room.busy,
      };
    })
    .sort((a, b) => b.ts - a.ts);
}
