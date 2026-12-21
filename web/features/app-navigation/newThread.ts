import type { CommandOutcome, RoomCommand } from "../../../shared/commands";
import type { ContentRpcClient } from "../../../shared/contentRpc";
import { isOwnerOnlyId } from "../../../shared/dm";
import { newThreadId, threadTitle } from "../chat/model";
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

/** Makes a thread and posts `text` as its first message, the room commands that the room's own "Criar thread" and
 *  composer send (shared/commands.ts `epic`, `msg`). Its title is the start of the text (messageThreadTitle), as
 *  "Criar thread" on a message. `via` names where it came from for the server's count. Resolves with the thread's
 *  id; rejects with the room's reason when it refused either one. */
export async function startThread(
  run: RunRoomCommand,
  text: string,
  fallbackTitle: string,
  via?: "inbox",
): Promise<string> {
  const body = text.trim();
  if (!body) throw new Error("empty");
  const id = newThreadId();
  const made = await run({
    t: "epic",
    title: threadTitle(body) || fallbackTitle,
    id,
    ...(via ? { via } : {}),
  });
  if (!made.ok) throw new Error(made.error);
  const said = await run({
    t: "msg",
    thread: id,
    text: body,
    client_id: crypto.randomUUID(),
  });
  if (!said.ok) throw new Error(said.error);
  return id;
}
