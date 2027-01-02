// Sync helpers for a room replica (docs/content-rpc.md): read messages by id over the content API and turn them into
// room events for the shared reducer (shared/replica/reduce.ts). The browser's ws-me data flow uses them; the CLI can
// use the same ones. Isomorphic: no DOM, no node:.
import type { ContentRpcClient } from "../contentRpc";
import { isRoomEventValue, type RoomStateEvent } from "../events";
import type { Ack, Message, Room, RoomEvent } from "../room";
import { reduceRoom } from "./reduce";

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
): Promise<RoomStateEvent | null> {
  const out = await client.call("room.get", {
    room: roomId,
    thread,
    ...(resume ? { resume } : {}),
  });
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
  const voice = m.files?.find((file) => file.voice)?.voice;
  return [
    { t: "msg", m },
    m.deleted
      ? { t: "msgEdit", id: m.id, text: "", deleted: m.deleted }
      : {
          t: "msgEdit",
          id: m.id,
          text: m.text, // raw-text: the replica keeps the stored text
          ...(m.edited ? { edited: m.edited } : {}),
          ...(voice ? { words: voice.words ?? [] } : {}),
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

/** The most messages that a copy keeps through a whole state: they are read again in one request. */
const KEPT_MAX = 1000;
/** A whole state has the newest messages of each thread only. The older ones that this device has of an unread thread,
 *  and of the one on screen (`shown`), stay in `next`, when the counts say that none is missing between: the thread
 *  got as many messages since the copy's own counts as the copy and the state have. If not, only the server's stay,
 *  and the thread reads the rest a page at a time, as any thread. */
function keepHeld(current: Room, next: Room, shown?: string): Room {
  const from = current.countsAt,
    upto = next.countsAt;
  if (from === undefined || upto === undefined) return next;
  const first = new Map<string, number>(),
    news = new Map<string, Set<number>>();
  for (const m of next.messages)
    first.set(m.thread, Math.min(first.get(m.thread) ?? m.id, m.id));
  for (const m of [...current.messages, ...next.messages])
    if (m.id > from && m.id <= upto)
      news.set(m.thread, (news.get(m.thread) ?? new Set()).add(m.id));
  const whole = new Set(
    [...(current.unread ?? []), ...(next.unread ?? []), shown].filter(
      (thread) => {
        const now = thread && next.counts?.[thread];
        // The counts name each thread that has a message: one that is not there had none.
        return (
          !!current.counts &&
          !!now &&
          now - (current.counts[thread] ?? 0) === (news.get(thread)?.size ?? 0)
        );
      },
    ),
  );
  const held = current.messages
    .filter(
      (m) => whole.has(m.thread) && m.id < (first.get(m.thread) ?? -Infinity),
    )
    .sort((a, b) => a.id - b.id)
    .slice(-KEPT_MAX);
  if (!held.length) return next;
  return {
    ...next,
    messages: [...held, ...next.messages].sort((a, b) => a.id - b.id),
    kept: held.map((m) => m.id),
  };
}
/** reduceRoom for a client that reads its kept messages again (`Room.kept`, then checkKept). `shown`: the thread on
 *  screen. */
export function reduceState(
  current: Room | null,
  event: RoomEvent,
  id: string,
  shown?: string,
): Room | null {
  const next = reduceRoom(current, event, id);
  return next && event.t === "state" && !event.resume && current?.id === id
    ? keepHeld(current, next, shown)
    : next;
}
/** The kept messages of `asked` as the server has them now (`read`). One that changed here during the read stays kept,
 *  so it is read again. One that is gone, or in another thread, makes the counts worth nothing: the kept messages of
 *  its thread go. */
export function checkKept(
  room: Room,
  asked: Room,
  read: Pick<MessagesByIds, "messages">,
): Room {
  const asks = new Set(asked.kept),
    before = new Map(asked.messages.map((m) => [m.id, m])),
    now = new Map(read.messages.map((m) => [m.id, m])),
    kept = new Set(room.kept);
  /** This answer is about it: it is still kept, and nothing changed it here since the question. */
  const answered = (m: Message) =>
    kept.has(m.id) && asks.has(m.id) && before.get(m.id) === m;
  const wrong = new Set(
    room.messages
      .filter((m) => answered(m) && now.get(m.id)?.thread !== m.thread)
      .map((m) => m.thread),
  );
  const rows = room.messages.filter(
      (m) => !kept.has(m.id) || !wrong.has(m.thread),
    ),
    left = rows.filter((m) => kept.has(m.id) && !answered(m)).map((m) => m.id);
  return {
    ...room,
    messages: rows.map((m) => (answered(m) ? now.get(m.id)! : m)),
    kept: left.length ? left : undefined,
  };
}
