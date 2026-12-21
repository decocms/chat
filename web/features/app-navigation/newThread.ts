import type { CommandOutcome, RoomCommand } from "../../../shared/commands";
import type { ContentRpcClient } from "../../../shared/contentRpc";
import { isOwnerOnlyId } from "../../../shared/dm";
import { roomsOnly, type RoomSummary } from "../home/model";

/**
 * "Nova thread" on the Inbox's + (Viktor, deco.chat b1e9be13fb69 msg 4690): pick a room, write the first message,
 * and the thread opens beside the Inbox's list, without going into the room.
 */

/** The rooms a new thread can go to: your rooms (no DM, no group conversation, no smart Inbox, no chat channel), the
 *  one you opened last first. The first one is the default: the last room you were in. */
export const threadRooms = (books: readonly RoomSummary[]) =>
  roomsOnly(books)
    .filter((room) => !isOwnerOnlyId(room.id))
    .sort(
      (a, b) =>
        (b.opened_at ?? 0) - (a.opened_at ?? 0) ||
        (b.updated_at ?? 0) - (a.updated_at ?? 0),
    );

/** Runs one room command: the room's own `request` where the room is open, else `overRpc` (the content API). */
export type RunRoomCommand = (command: RoomCommand) => Promise<CommandOutcome>;

/** A room's commands over the content API (`room.command`), so the room need not be open (the Inbox). */
export const overRpc =
  (rpc: Pick<ContentRpcClient, "call">, room: string): RunRoomCommand =>
  async (command) => {
    const out = await rpc.call("room.command", { room, command });
    return out.ok ? { ok: true } : { ok: false, error: out.error.message };
  };
