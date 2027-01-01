// What the rail draws, from its shape (railFolders.ts) and the rooms and folders it has: the tiles in order, with the
// quiet rooms folded (railActivity.ts). Pure: RailRooms draws it.
import { roomRailTint, type RoomSummary } from "../../home/model";
import type { MeResult } from "../../../../shared/schemas";
import type { Facts } from "../../../../shared/state/types";
import { foldQuiet, isActiveRoom, railRows } from "../railActivity";
import type { RailEntry, RailFolder, RailShape } from "../railFolders";

type RoomEntry = Extract<RailEntry, { kind: "room" }>;
/** A folder as drawn: `shown` are its rooms on the rail, `quiet` the count of its "+N". */
export type DrawnFolder = Extract<RailEntry, { kind: "folder" }> & {
  shown: RoomSummary[];
  quiet: number;
};
/** One item of the rail. Neighbours of one colour stand as a group on a tinted backdrop; a folder breaks the run. Each
 *  tile carries its run's tint, with the run's corners on its first and last tile. */
export type RailTile = {
  entry: RoomEntry | DrawnFolder;
  id: string;
  tint: string | undefined;
  joinsBefore: boolean;
  joinsAfter: boolean;
  first: boolean;
};

/** The rail's items with their rooms, from `shape` (a folder made by a drop a moment ago is drawn before the server
 *  knows it). */
function entriesOf(
  shape: RailShape,
  rooms: ReadonlyMap<string, RoomSummary>,
  folders: ReadonlyMap<string, RailFolder>,
) {
  return shape.flatMap((item): RailEntry[] => {
    if ("room" in item) {
      const room = rooms.get(item.room);
      return room ? [{ kind: "room", room }] : [];
    }
    const inside = item.rooms.flatMap((id) => rooms.get(id) ?? []);
    if (!inside.length) return [];
    const folder = folders.get(item.folder) ?? {
      id: item.folder,
      name: null,
      tint: null,
      position: null,
    };
    return [{ kind: "folder", folder, rooms: inside }];
  });
}

const tintOf = (entry: RoomEntry | DrawnFolder | undefined) =>
  entry?.kind === "room" ? roomRailTint(entry.room) : undefined;

/**
 * The rooms with no activity for you fold (railActivity.ts; a room you opened in the last 24 h stays): a "+N" at the
 * end of each folder opens its rooms in their places until you fold them again (`unfolded`); "Outras salas (N)" at the
 * end of the rooms outside folders opens Cmd+K with only them, each with "Ligar agent" (Gui, thread ee29f46e). The
 * rail's order and a drop still work on every room (`shape`); only the drawing leaves the quiet ones out.
 */
export function railDrawing(
  shape: RailShape,
  me: MeResult | null,
  facts: Facts,
  /** The room on screen stays on the rail. */
  roomId: string | null,
  unfolded: (folder: string) => boolean,
) {
  const rows = railRows(facts);
  // The 24 h window (RECENT_OPEN_MS) is read against the clock each time /api/me or a room's row changes, which is
  // often: a room leaves the rail at the next change after its window ends.
  const isActive = (room: RoomSummary) =>
    isActiveRoom(room, {
      open: roomId === room.id,
      row: rows.get(room.id),
      now: Date.now(),
    });
  const entries = entriesOf(
    shape,
    new Map(me?.books.map((room) => [room.id, room])),
    new Map(me?.folders?.map((folder) => [folder.id, folder])),
  );
  const drawn = entries.flatMap((entry): (RoomEntry | DrawnFolder)[] => {
    if (entry.kind === "room") return isActive(entry.room) ? [entry] : [];
    const fold = foldQuiet(entry.rooms, isActive, unfolded(entry.folder.id));
    return [{ ...entry, ...fold }];
  });
  const tiles = drawn.map((entry, index): RailTile => {
    const tint = tintOf(entry);
    return {
      entry,
      id: entry.kind === "room" ? entry.room.id : entry.folder.id,
      tint,
      joinsBefore: !!tint && tintOf(drawn[index - 1]) === tint,
      joinsAfter: !!tint && tintOf(drawn[index + 1]) === tint,
      first: index === 0,
    };
  });
  return {
    /** Each room's news and red number. */
    rows,
    tiles,
    /** Every sortable id, in the order on screen: a folder, then its rooms. */
    ids: drawn.flatMap((entry) =>
      entry.kind === "room"
        ? [entry.room.id]
        : [entry.folder.id, ...entry.shown.map((room) => room.id)],
    ),
    /** The quiet rooms outside folders ("Outras salas (N)"). */
    quiet: entries.flatMap((entry) =>
      entry.kind === "room" && !isActive(entry.room) ? [entry.room.id] : [],
    ),
  };
}
