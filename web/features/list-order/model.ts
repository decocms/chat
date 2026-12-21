import { notifiedFirst } from "../../../shared/state/select";
// The ⇅ menu of a list (Pamela, deco.chat thread df22340d, "Ordenar e filtrar", approved mock "ordenar"): what a list
// shows (Mostrar) and in which order (Ordenar), one choice per list (the Inbox, the DMs, each room's threads) and per
// person, kept in this browser. The default is every row, newest first (#1523).

/** Mostrar: every row, the rows that wait on you, or the rows where you wrote last (they wait on the other person). */
export type ListShow = "all" | "you" | "them";
/** Ordenar: newest first (#1523), the rows with a red number or an @ first, or the open rows first and the done ones
 *  at the end (#1090). */
export type ListSort = "recent" | "notif" | "open";
export type ListPrefs = { show: ListShow; sort: ListSort };
/** The Inbox's Pra você, the Inbox's DMs, or one room's threads. */
export type ListKey = "inbox" | "dms" | `room:${string}`;

export const LIST_SHOWS: readonly ListShow[] = ["all", "you", "them"];
export const LIST_SORTS: readonly ListSort[] = ["recent", "notif", "open"];
export const DEFAULT_PREFS: ListPrefs = Object.freeze({
  show: "all",
  sort: "recent",
});

export const roomList = (room: string): ListKey => `room:${room}`;

/** The sorts a list offers: the DMs have no done conversation, so no "Abertas primeiro". */
export const listSorts = (list: ListKey): readonly ListSort[] =>
  list === "dms" ? LIST_SORTS.filter((sort) => sort !== "open") : LIST_SORTS;

/** A stored choice, checked: an unknown value (an older or newer app) is the default, and the DMs never sort open
 *  first. */
export function listPrefs(list: ListKey, stored: unknown): ListPrefs {
  const one =
    stored && typeof stored === "object"
      ? (stored as Record<string, unknown>)
      : {};
  const show = LIST_SHOWS.find((value) => value === one.show);
  const sort = listSorts(list).find((value) => value === one.sort);
  return {
    show: show ?? DEFAULT_PREFS.show,
    sort: sort ?? DEFAULT_PREFS.sort,
  };
}

export const isDefaultPrefs = (prefs: ListPrefs) =>
  prefs.show === DEFAULT_PREFS.show && prefs.sort === DEFAULT_PREFS.sort;

/** One key per person in this browser: two accounts on one computer keep their own choices. */
export const listOrderKey = (me: string) =>
  `vb:listOrder:${me.trim().toLowerCase()}`;

/** Every list's choice of one person, as stored (JSON, by list key). Broken JSON or no storage: none. */
export function readListOrder(
  storage: Pick<Storage, "getItem"> | null,
  me: string,
): Record<string, unknown> {
  if (!storage || !me) return {};
  try {
    const value: unknown = JSON.parse(
      storage.getItem(listOrderKey(me)) ?? "{}",
    );
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/** The stored choices with one list's new choice. A list back at the default is dropped (nothing to keep). */
export function withListPrefs(
  stored: Record<string, unknown>,
  list: ListKey,
  prefs: ListPrefs,
): Record<string, unknown> {
  const next = { ...stored };
  if (isDefaultPrefs(prefs)) delete next[list];
  else next[list] = { show: prefs.show, sort: prefs.sort };
  return next;
}

export function writeListOrder(
  storage: Pick<Storage, "setItem" | "removeItem"> | null,
  me: string,
  stored: Record<string, unknown>,
) {
  if (!storage || !me) return;
  try {
    if (Object.keys(stored).length)
      storage.setItem(listOrderKey(me), JSON.stringify(stored));
    else storage.removeItem(listOrderKey(me));
  } catch {
    /* Disabled or full storage: the choice lasts this page. */
  }
}

/** What the menu needs to know of a row. */
export type ListRowFacts = {
  /** The newest activity (ms). */
  at: number;
  /** Its red number or its @ (your notifications). */
  notified: boolean;
  /** Done (a thread): it goes to the end with "Abertas primeiro". */
  done: boolean;
  /** It waits on you: something asks you (a question, a request, a review), or a conversation unread for you. */
  waitsOnYou: boolean;
  /** You (not your agent) wrote its last line. "Esperando resposta" uses it while the app has no clock of "waiting
   *  on the other person" (the mock's approximation). */
  youWroteLast: boolean;
};

/** Does a row pass the Mostrar choice. */
export function listShows(show: ListShow, row: ListRowFacts) {
  if (show === "you") return row.waitsOnYou;
  if (show === "them") return row.youWroteLast && !row.done;
  return true;
}

/** The rows that the list draws, in its order. `keep`: the open row, never left out by Mostrar (its place is the
 *  caller's, room-sidebar/inbox.ts heldRow and threadInbox.ts keepOpen). The pinned chat is not a row of any list
 *  (ChatPinned): it stays on top. Each part is newest first; equal times keep the order they came in. */
export function arrangeList<T>(
  rows: readonly T[],
  prefs: ListPrefs,
  facts: (row: T) => ListRowFacts,
  keep?: (row: T) => boolean,
): T[] {
  const lines = rows.map((row, index) => ({ row, index, ...facts(row) }));
  const shown = lines.filter(
    (line) => listShows(prefs.show, line) || !!keep?.(line.row),
  );
  // Recentes: newest first; equal times keep the order they came in.
  const recent = shown.sort((a, b) => b.at - a.at || a.index - b.index);
  // Notificações primeiro is the state module's notifiedFirst (#1545's parts, reused, not copied).
  const arranged =
    prefs.sort === "notif"
      ? notifiedFirst(recent, (line) => Number(line.notified))
      : prefs.sort === "open"
        ? [
            ...recent.filter((line) => !line.done),
            ...recent.filter((line) => line.done),
          ]
        : recent;
  return arranged.map((line) => line.row);
}

/** A DM's or group's row (shared/state/select.ts roomRows): it waits on you with a red number; you wrote last when
 *  its newest message is yours and not your agent's. Your own DM ("Você") waits on nobody. */
export function conversationFacts(
  row: {
    at: number;
    red: number;
    self?: boolean;
    room: { last_by?: string | null; last_agent?: number | null };
  },
  me: string,
): ListRowFacts {
  return {
    at: row.at,
    notified: row.red > 0,
    done: false,
    waitsOnYou: row.red > 0,
    youWroteLast:
      !row.self &&
      !!me &&
      row.room.last_by?.toLowerCase() === me.toLowerCase() &&
      !row.room.last_agent,
  };
}
