// The pills under a list's top bar (version B; Gimenes, deco.chat df22340d msgs 4726, 4745): one row of filter pills
// for the Inbox and for a room's threads. They replace #1554's ⇅ menu: its Mostrar filters are pills now, and the
// order is always newest first (msg 4594), so a list has one filter and no sort. Pure.

/** What a list shows: every row, the rows with something new for you, the rows that wait on you, or the open
 *  threads (not done, no DM). */
export type ListFilter = "all" | "unread" | "waiting" | "open";

/** The Inbox's pills. "all" is Pra você (its stored name since the Inbox had two tabs); "dms" is
 *  the DM list. The other three filter Pra você's rows. */
export type InboxPill = "all" | "dms" | "unread" | "waiting" | "open";
export const INBOX_PILLS: readonly InboxPill[] = [
  "all",
  "dms",
  "unread",
  "waiting",
  "open",
];

/** A room's pills: Pra você and Todas (the room's chips), Não lidas (the threads of the room with something new for
 *  you), and Fixados (the room's pinned items, in the list's place; the pin button is gone, msg 4726). */
export type RoomPill = "you" | "all" | "unread" | "pins";
export const ROOM_PILL_IDS: readonly RoomPill[] = [
  "you",
  "all",
  "unread",
  "pins",
];

/** The pills a room shows. A phone has no Fixados: its pinned items are the room's own section (PhoneRoomSection). */
export const roomPills = (pins: boolean): readonly RoomPill[] =>
  pins ? ROOM_PILL_IDS : ROOM_PILL_IDS.filter((pill) => pill !== "pins");

/** The filter of an Inbox pill: Pra você and DMs show every row of their list. */
export const inboxFilter = (pill: InboxPill): ListFilter =>
  pill === "all" || pill === "dms" ? "all" : pill;

/** The filter of a room pill: Não lidas filters the room's threads; Pra você and Todas are the room's own chips. */
export const roomFilter = (pill: RoomPill): ListFilter =>
  pill === "unread" ? "unread" : "all";

/** A stored Inbox pill, checked: an unknown value (an older or newer app) is Pra você. */
export const inboxPill = (stored: unknown): InboxPill =>
  INBOX_PILLS.find((pill) => pill === stored) ?? "all";

/** What a pill needs to know of a row. */
export type ListRowFacts = {
  /** The newest activity (ms). */
  at: number;
  /** Something new for you: bold, or a red number. */
  unread: boolean;
  /** It waits on you: something asks you (a question, a request, a review), or a conversation unread for you. */
  waitsOnYou: boolean;
  /** A thread that is not done. A DM or group is not a thread. */
  open: boolean;
};

/** Does a row pass the filter. */
export function listShows(filter: ListFilter, row: ListRowFacts) {
  if (filter === "unread") return row.unread;
  if (filter === "waiting") return row.waitsOnYou;
  if (filter === "open") return row.open;
  return true;
}

/** The rows that the list draws, newest first (msg 4594; equal times keep the order they came in), through the
 *  filter. `keep`: the open row, never left out (its place is the caller's: room-sidebar/inbox.ts heldRow and
 *  threadInbox.ts keepOpen). */
export function arrangeList<T>(
  rows: readonly T[],
  filter: ListFilter,
  facts: (row: T) => ListRowFacts,
  keep?: (row: T) => boolean,
): T[] {
  return rows
    .map((row, index) => ({ row, index, ...facts(row) }))
    .filter((line) => listShows(filter, line) || !!keep?.(line.row))
    .sort((a, b) => b.at - a.at || a.index - b.index)
    .map((line) => line.row);
}

/** The numbers on the pills: how many rows are unread and how many wait on you. */
export function listCounts<T>(
  rows: readonly T[],
  facts: (row: T) => ListRowFacts,
) {
  let unread = 0,
    waiting = 0;
  for (const row of rows) {
    const one = facts(row);
    if (one.unread) unread++;
    if (one.waitsOnYou) waiting++;
  }
  return { unread, waiting };
}

/** A DM's or group's row (shared/state/select.ts roomRows): unread when bold or with a red number; it waits on you
 *  with a red number. Never "open": it is not a thread. */
export function conversationFacts(row: {
  at: number;
  red: number;
  unread: boolean;
}): ListRowFacts {
  return {
    at: row.at,
    unread: row.unread || row.red > 0,
    waitsOnYou: row.red > 0,
    open: false,
  };
}
