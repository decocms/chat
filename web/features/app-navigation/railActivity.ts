// The rail's active rooms (Gui, deco.chat thread ee29f46e and msg 5229: the sidebar is the rooms where your agent is
// on): the rail shows the rooms with activity for you and folds the others into a "+N", one at the end of each folder
// (opens them in place) and one "Outras salas (N)" at the end of the rooms outside folders (opens Cmd+K with only
// them, each with "Ligar agent"). Pure: AppNavigation draws it.
import type { RoomSummary } from "../home/model";

/** What the rail knows of a room besides its row of /api/me. */
export type RoomActivity = {
  /** It is the room on screen. */
  open: boolean;
  /** Its row in the state module (`roomRows`): bold, a red number (an @mention, an ask) or news on its edge. */
  row?: {
    unread: boolean;
    red: number;
    news: "human" | "agent" | null;
  } | null;
};

/** Active: your agent is on there, you starred it, something new waits there, or it is open. An older server sends no
 *  agent_on: only the other reasons count. */
export function isActiveRoom(
  room: Pick<RoomSummary, "agent_on" | "favorite_at">,
  { open, row }: RoomActivity,
): boolean {
  if (room.agent_on === 1) return true;
  if ((room.favorite_at ?? 0) > 0) return true;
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
