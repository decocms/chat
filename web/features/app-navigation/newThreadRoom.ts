// The room that Nova thread's composer writes in (NewThreadLauncher): the room composer (ComposerForm) needs the room
// (its members, names and handles for the @ list, its threads), the room's agents (the @ list's agents and their tint)
// and the room's own command and upload ports. From the Inbox the room is not open: its snapshot and agents come over
// HTTP once per pick (the same reads a light socket and the agents list do), with no socket and nothing kept open.
// A room's + passes its open room and its own request instead.
import type { Room } from "../../../shared/room";
import type { AgentsResult } from "../../../shared/schemas";
import type { RoomStateEvent } from "../../../shared/events";
import { reduceRoom } from "../../../shared/replica/reduce";
import { composerAgents } from "../room-scope/model";
import type { ComposerAgent } from "../composer/types";

export type LauncherRoom = Readonly<{
  room: Room;
  agents: readonly ComposerAgent[];
  agentsByFull: Readonly<Record<string, string>>;
}>;

/** Reads `roomId` for the launcher's composer: its snapshot (GET /api/books/:id/room) and its agents (GET
 *  /api/books/:id/agents). No snapshot (offline, not a member) is null; no agents read leaves the @ list to people.
 *  `known`: the room as the app already has it open (a room's +), read in place of the snapshot. */
export async function loadLauncherRoom(
  roomId: string,
  account: string,
  read: {
    room: (roomId: string) => Promise<RoomStateEvent | null>;
    agents: (roomId: string) => Promise<AgentsResult>;
  },
  known?: Room | null,
): Promise<LauncherRoom | null> {
  const [snapshot, data] = await Promise.all([
    known?.id === roomId ? Promise.resolve(null) : read.room(roomId),
    read.agents(roomId).catch(() => null),
  ]);
  const room =
    known?.id === roomId
      ? known
      : snapshot
        ? reduceRoom(null, snapshot, roomId)
        : null;
  if (!room || room.me !== account) return null;
  const { agents, agentsByFull } = composerAgents(data, account, room.handles);
  return { room, agents, agentsByFull };
}
