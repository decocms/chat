// "Arquivar sala" for everyone (books.archived_at, src/rooms.ts archiveRoom): the pure rules that the Worker, the Book
// and the browser share. A DM and a group keep the personal archive (members.archived_at, src/dm.ts). Browser-safe.

/** Why a write in a room archived for everyone is refused (HTTP 409, a room command's REFUSED, a tool's error). */
export const ROOM_ARCHIVED = "this room is archived: restore it to write";

/** The room commands that change what the room holds: an archived room is read-only, so it refuses them. Reads,
 *  typing, the call, your own settings (approve rules, dismissed briefs) and the sidebar's order still work. */
export const ARCHIVED_REFUSED_COMMANDS: ReadonlySet<string> = new Set([
  "msg",
  "schedule.add",
  "schedule.edit",
  "schedule.time",
  "schedule.now",
  "msg.edit",
  "msg.delete",
  "react",
  "poll.create",
  "vote",
  "poll.close",
  "doc",
  "title",
  "epic",
  "epic.owner",
  "epic.rename",
  "epic.del",
  "epic.kill",
  "epic.restore",
  "epic.done",
  "epic.status",
  "task.add",
  "task.toggle",
  "task.status",
  "task.rename",
  "task.del",
  "task.assign",
  "pin.add",
  "pin.del",
  "decision.del",
  "suggestion",
  "ask.dismiss",
]);

/** Who archived the room, and when (the room's meta, /api/archived). */
export type RoomArchived = { at: number; by: string };

/** Whether "Arquivar" in a room's menu archives for everyone (scope "room") or only for you (scope "me"): a DM, a
 *  group, a smart Inbox and a chat channel are archived per person. */
export const archiveScopeOf = (room: {
  id: string;
  dm?: boolean | number | null;
  group?: boolean | number | null;
}): "room" | "me" =>
  room.dm || room.group || /^(dm|si|ch)[0-9a-f]{20}$/.test(room.id)
    ? "me"
    : "room";
