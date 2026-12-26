import type { MeResult, SearchResult } from "../../../shared/schemas";
import { homeText, type HomeLanguage } from "../home/copy";
import {
  dmEntry,
  epicTarget,
  messageTarget,
  searchRooms,
  targetHref,
  type RoomTarget,
} from "../home/model";
import type { RecentPlace } from "../navigation/recent";
import type { IconName } from "../../lib/studio/icons";
import { onlyRooms } from "./search";
import {
  commandById,
  commandPicks,
  withSearchCommands,
  type CommandId,
  type CommandKeys,
} from "./commands";

/** One result of Search, as Cmd+K (SearchPalette) and the phone home's search in place (HomeSearch) draw it. */
export type SearchRow = {
  key: string;
  group: "link" | "recent" | "rooms" | "dms" | "epics" | "messages";
  target: RoomTarget;
  title: string;
  detail: string;
  /** A room or DM row (and a link or recent place you know): its room. Cmd+K draws its icon and star from it. */
  room?: MeResult["books"][number];
  person?: { email: string; version?: number | null };
  /** A thread or a message: when it was written. */
  ts?: number;
  /** A done thread. */
  done?: boolean;
};

export const SEARCH_GROUPS = [
  "link",
  "recent",
  "rooms",
  "dms",
  "epics",
  "messages",
] as const;

/** The rows of Search in the session's own order (search.ts `targets`): a pasted link alone, else the recent places
 *  while nothing is typed, then your rooms, your DMs, the threads and what was said. */
export function searchRows(input: {
  me: MeResult | null;
  lang: HomeLanguage;
  query: string;
  recent: readonly RecentPlace[];
  result: SearchResult | null;
  link: RoomTarget | null;
  /** Only these rooms (search.ts `only`, the rail's "Outras salas (N)"). */
  only?: readonly string[] | null;
}): SearchRow[] {
  const { me, lang, query, result, link } = input;
  const text = (key: Parameters<typeof homeText>[1]) => homeText(lang, key);
  if (input.only)
    return onlyRooms(me?.books ?? [], query, input.only).map(
      (room): SearchRow => ({
        key: "room:" + room.id,
        group: "rooms",
        target: { roomId: room.id },
        title: room.title ?? "deco.chat",
        detail: room.folder ?? "",
        room,
      }),
    );
  if (link) {
    // A pasted link to a room of this app: its one row, named by what this device knows about the place.
    const room = me?.books.find((book) => book.id === link.roomId),
      dm = room?.dm ? dmEntry(me, room.id) : undefined,
      topic =
        link.thread && link.thread !== "main"
          ? me?.waits.find(
              (wait) =>
                wait.book_id === link.roomId && wait.thread === link.thread,
            )?.topic
          : undefined;
    return [
      {
        key: "link:" + targetHref(link),
        group: "link",
        target: link,
        title: dm
          ? dm.self
            ? text("you")
            : dm.name
          : (room?.title ?? text("searchOpenLink")),
        detail: topic || (room ? text("searchOpenLink") : targetHref(link)),
        room,
        person: dm ? { email: dm.email, version: dm.version } : undefined,
      },
    ];
  }
  // A place you had on screen: the room's name as you know it now, and the thread's as it was when you were there.
  const recent = (query.trim() ? [] : input.recent).map((place): SearchRow => {
    const dm = dmEntry(me, place.roomId),
      room = me?.books.find((book) => book.id === place.roomId) ?? dm?.room,
      target = { roomId: place.roomId, thread: place.thread };
    return {
      key: "recent:" + targetHref(target),
      group: "recent",
      target,
      title: dm
        ? dm.self
          ? text("you")
          : dm.name
        : room?.title || place.room || "deco.chat",
      detail:
        place.thread === "main"
          ? dm
            ? ""
            : text("main")
          : place.title || text("searchThread"),
      room,
      person: dm ? { email: dm.email, version: dm.version } : undefined,
    };
  });
  return [
    ...recent,
    ...searchRooms(me?.books ?? [], query).map((room): SearchRow => {
      const dm = room.dm ? dmEntry(me, room.id) : undefined;
      return {
        key: "room:" + room.id,
        group: room.dm ? "dms" : "rooms",
        target: { roomId: room.id },
        title: dm
          ? dm.self
            ? text("you")
            : dm.name
          : (room.title ?? "deco.chat"),
        detail: dm ? "" : (room.folder ?? ""),
        room,
        person: dm ? { email: dm.email, version: dm.version } : undefined,
      };
    }),
    ...(result?.epics ?? []).map((epic): SearchRow => ({
      key: "epic:" + epic.room_id + ":" + epic.id,
      group: "epics",
      target: epicTarget(epic),
      title: epic.title,
      detail: epic.room + (epic.done ? " · " + text("doneThread") : ""),
      ts: epic.ts,
      done: epic.done,
    })),
    ...(result?.messages ?? []).map((message): SearchRow => ({
      key: "msg:" + message.room_id + ":" + message.id,
      group: "messages",
      target: messageTarget(message),
      title:
        message.snippet || message.files.map((file) => file.name).join(", "),
      detail: message.room + (message.topic ? " › " + message.topic : ""),
      ts: message.ts,
    })),
  ];
}

export type CommandRow = {
  key: string;
  group: "actions";
  command: CommandId;
  title: string;
  icon: IconName;
  keys: CommandKeys;
};

export type PaletteRow = SearchRow | CommandRow;

export const isCommandRow = (row: PaletteRow): row is CommandRow =>
  row.group === "actions";

const commandRow = (id: CommandId): CommandRow => {
  const command = commandById(id);
  return {
    key: "command:" + command.id,
    group: "actions",
    command: command.id,
    title: command.label,
    icon: command.icon,
    keys: command.keys,
  };
};

/** Cmd+K rows: searchRows plus the actions, in the session's entries() order.
 *  HomeSearchResults keeps searchRows and does not use this. */
export function paletteRows(input: {
  me: MeResult | null;
  lang: HomeLanguage;
  query: string;
  recent: readonly RecentPlace[];
  result: SearchResult | null;
  link: RoomTarget | null;
  only?: readonly string[] | null;
  inline?: boolean;
  thread?: boolean;
}): PaletteRow[] {
  const rows = searchRows(input);
  if (input.inline || input.only || input.link) return rows;
  const picks = commandPicks(input.query, !!input.thread);
  return withSearchCommands(rows, picks, input.query, (row) => row.group).map(
    (row) => ("id" in row ? commandRow(row.id) : row),
  );
}

/** Groups in the order they appear in `rows`. "Ações" is not in a fixed slot. */
export function paletteGroups(rows: readonly PaletteRow[], lang: HomeLanguage) {
  const groups: {
    group: string;
    label: string;
    rows: { row: PaletteRow; index: number }[];
  }[] = [];
  for (const [index, row] of rows.entries()) {
    const last = groups.at(-1);
    if (!last || last.group !== row.group)
      groups.push({
        group: row.group,
        label: paletteGroupLabel(row.group, lang),
        rows: [{ row, index }],
      });
    else last.rows.push({ row, index });
  }
  return groups;
}

function paletteGroupLabel(group: string, lang: HomeLanguage) {
  if (group === "actions") return "Ações";
  return homeText(
    lang,
    group === "link"
      ? "searchLink"
      : group === "recent"
        ? "searchRecent"
        : group === "rooms"
          ? "searchRooms"
          : group === "dms"
            ? "searchDms"
            : group === "epics"
              ? "epics"
              : "conversations",
  );
}

/** The rows by group, in the groups' order, each with its label and each row's index in `rows`. */
export function searchGroups(rows: readonly SearchRow[], lang: HomeLanguage) {
  return SEARCH_GROUPS.map((group) => ({
    group,
    label: homeText(
      lang,
      group === "link"
        ? "searchLink"
        : group === "recent"
          ? "searchRecent"
          : group === "rooms"
            ? "searchRooms"
            : group === "dms"
              ? "searchDms"
              : group === "epics"
                ? "epics"
                : "conversations",
    ),
    rows: rows
      .map((row, index) => ({ row, index }))
      .filter(({ row }) => row.group === group),
  })).filter(({ rows }) => rows.length);
}
