// The rail's active rooms (Gui, deco.chat thread ee29f46e and msg 5229: the sidebar is the rooms where your agent is
// on, plus the rooms you opened in the last 24 h, Gui and Pamela, msg m7666): the rail shows the rooms with activity for you and folds the others into a "+N", one at the end of each folder
// (opens them in place) and one "Outras salas (N)" at the end of the rooms outside folders (opens Cmd+K with only
// them, each with "Ligar agent"). Pure: rail/drawing.ts uses it, rail/RailRooms draws it.
import { roomRows, type RoomRow } from "../../../shared/state/select";
import type { Facts } from "../../../shared/state/types";
import type { RoomSummary } from "../home/model";

/** A room you opened in this window stays on the rail: a room you came to by a link and left is still there the next
 *  day (Rafael, the Grain call). */
const RECENT_OPEN_MS = 24 * 60 * 60 * 1000;

/** The rail's rooms: their red number and news (the state module's `roomRows`, the rows of Salas); the rail keeps your
 *  order (railFolders.ts). */
export const railRows = (facts: Facts): ReadonlyMap<string, RoomRow> =>
  new Map(roomRows(facts, "rooms").map((row) => [row.room.id, row]));

/** What the rail knows of a room besides its row of /api/me. */
export type RoomActivity = {
  /** It is the room on screen. */
  open: boolean;
  /** The time now (ms): `opened_at` counts while it is newer than `now - RECENT_OPEN_MS`. */
  now: number;
  /** Its row in the state module (`roomRows`): bold, a red number (an @mention, an ask) or news on its edge. */
  row?: {
    unread: boolean;
    red: number;
    news: "human" | "agent" | null;
  } | null;
};

/** Active: your agent is on there, you starred it, something new waits there, it is open, or you opened it in the last
 *  24 h (`opened_at`, which the server writes on each open of the room on any of your devices; writing in a room opens
 *  it). An older server sends no agent_on: only the other reasons count. */
export function isActiveRoom(
  room: Pick<RoomSummary, "agent_on" | "favorite_at" | "opened_at">,
  { open, row, now }: RoomActivity,
): boolean {
  if (room.agent_on === 1) return true;
  if ((room.favorite_at ?? 0) > 0) return true;
  if ((room.opened_at ?? 0) > now - RECENT_OPEN_MS) return true;
  if (row && (row.unread || row.red > 0 || row.news !== null)) return true;
  return open;
}

/** One list of the rail (a folder's rooms, or the rooms outside folders) as drawn: the active rooms in their order and
 *  the count of the others. `expanded`: every room in its order (the "+N" is open), the count stays for its chip. */
export function foldQuiet<T>(
  rooms: readonly T[],
  active: (room: T) => boolean,
  expanded: boolean,
): { shown: T[]; quiet: number } {
  const shown = rooms.filter(active);
  const quiet = rooms.length - shown.length;
  return { shown: expanded ? [...rooms] : shown, quiet };
}
