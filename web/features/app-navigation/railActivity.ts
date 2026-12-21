// The rail's active rooms (Pamela's "C+Gui (mescla)", deco.chat thread ee29f46e): the rail shows the rooms with
// activity for you, and folds the others into a "+N" at the end of their folder, or one "+N" at the end of the rooms
// outside folders. A "+N" opens its rooms in their places, and closes them again. Pure: AppNavigation draws it.
import type { RoomSummary } from "../home/model";

/** A room where you wrote stays active this long. */
export const ACTIVE_POST_MS = 24 * 60 * 60 * 1000;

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
  now: number;
};

/** Active: your agent is on there (first), you starred it, something new waits there, it is open, or you wrote there
 *  in the last 24 h. An older server sends no agent_on and no posted_at: only the other reasons count. */
export function isActiveRoom(
  room: Pick<RoomSummary, "agent_on" | "favorite_at" | "posted_at">,
  { open, row, now }: RoomActivity,
): boolean {
  if (room.agent_on === 1) return true;
  if ((room.favorite_at ?? 0) > 0) return true;
  if (row && (row.unread || row.red > 0 || row.news !== null)) return true;
  if (open) return true;
  const posted = room.posted_at ?? 0;
  return posted > 0 && now - posted < ACTIVE_POST_MS;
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
