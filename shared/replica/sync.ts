// Sync helpers for a room replica (docs/content-rpc.md): read messages by id over the content API and turn them into
// room events for the shared reducer (shared/replica/reduce.ts). The browser's ws-me data flow uses them; the CLI can
// use the same ones. Isomorphic: no DOM, no node:.
import type { ContentError, ContentRpcClient } from "../contentRpc";
import { isRoomEventValue, type RoomStateEvent } from "../events";
import type { Ack, Message, Room, RoomEvent } from "../room";

/** room.get's resume: the room a client has (its newest message id, the clock and epics hash of its state, and its
 *  change-log position). */
export type Resume = { since: number; at: number; eh?: string; rev: number };
/** The resume for a room the client keeps (docs/replica.md, "How the replica stays fresh", step 1). A room without a
 *  rev (an old cache), a clock or a message reads whole: the Book resumes only from its change log. */
export function resumeOf(
  room: Pick<Room, "messages" | "at" | "eh" | "rev"> | null | undefined,
): Resume | undefined {
  const since = room?.messages.at(-1)?.id;
  return room?.at && since && room.rev !== undefined
    ? { since, at: room.at, ...(room.eh ? { eh: room.eh } : {}), rev: room.rev }
    : undefined;
}
/** room.get over the content API: the room's `state` event (only what changed, with a resume), or null (it failed).
 *  As the socket does (isRoomEventValue): checked, then passed on as sent (extra keys stay). */
export async function readRoomState(
  client: ContentRpcClient,
  roomId: string,
  thread = "main",
  resume?: Resume,
  onError?: (error: ContentError) => void,
): Promise<RoomStateEvent | null> {
  const out = await client.call("room.get", {
    room: roomId,
    thread,
    ...(resume ? { resume } : {}),
  });
  if (!out.ok) onError?.(out.error);
  return out.ok && isRoomEventValue(out.result) && out.result.t === "state"
    ? out.result
    : null;
}

export type MessagesByIds = {
  messages: Message[];
  acks: Ack[];
  missing: number[];
};
/** Messages by id over the content API: one HTTP batch of messages.getMany calls (100 ids each). null = it failed. */
export async function readByIds(
  client: ContentRpcClient,
  roomId: string,
  ids: readonly number[],
): Promise<MessagesByIds | null> {
  const want = [...new Set(ids)];
  if (!want.length) return { messages: [], acks: [], missing: [] };
  const calls = [];
  for (let i = 0; i < want.length; i += 100)
    calls.push({
      method: "messages.getMany" as const,
      params: { room: roomId, ids: want.slice(i, i + 100) },
    });
  const out: MessagesByIds = { messages: [], acks: [], missing: [] };
  for (const outcome of await client.batch(calls)) {
    if (!outcome.ok) return null;
    out.messages.push(...outcome.result.items);
    out.acks.push(...outcome.result.acks);
    out.missing.push(...outcome.result.missing);
  }
  return out;
}

/** The room events that bring a message read over HTTP into a room (shared/replica/reduce.ts). The read is the message
 *  as it is now, whatever the notice said: a `msg` (added when the room does not have it) and then every field a
 *  change can touch (text, deleted, reactions, thread, choices, card). So notices that land out of order (a delete
 *  before its new) still end on the newest message. */
export function messageEvents(m: Message): RoomEvent[] {
  return [
    { t: "msg", m },
    m.deleted
      ? { t: "msgEdit", id: m.id, text: "", deleted: m.deleted }
      : {
          t: "msgEdit",
          id: m.id,
          text: m.text, // raw-text: the replica keeps the stored text
          ...(m.edited ? { edited: m.edited } : {}),
        },
    { t: "reactions", id: m.id, reactions: m.reactions ?? {} },
    { t: "moved", id: m.id, thread: m.thread },
    ...(m.choices
      ? [{ t: "closed" as const, id: m.id, choices: m.choices }]
      : []),
    ...(m.card ? [{ t: "msgCard" as const, id: m.id, card: m.card }] : []),
  ];
}
/** A batch read as room events: the acks first (as the socket's ackRows), then each message's events. */
export function batchEvents(read: MessagesByIds): RoomEvent[] {
  return [
    ...(read.acks.length ? [{ t: "ackRows" as const, acks: read.acks }] : []),
    ...read.messages.flatMap(messageEvents),
  ];
}
