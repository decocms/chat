// The reads of the state module (web/features/state/): one pure function for each fact that a view shows. They read
// the facts as drawn (the server's copies with the intents over them), never /api/me or a room directly.
import { isChatChannelId, isDmId, isSmartInboxId } from "../dm";
import type { Conversation, Facts, RoomFacts, Scope, Server } from "./types";

/** Unread conversations first, then newest activity within each group. The one order of every list. */
export function conversationOrder(
  a: { unread: boolean | number; at: number },
  b: { unread: boolean | number; at: number },
) {
  return Number(!!b.unread) - Number(!!a.unread) || b.at - a.at;
}

/** A room drawn as a conversation (a DM's layout): a DM, the old chat channel, or one of your groups. */
export const isConversation = (facts: Facts, room: string) =>
  isDmId(room) || isChatChannelId(room) || facts.rooms.get(room)?.group === 1;

/** A thread that the Inbox lists: not a room's main, not the smart Inbox's own, not done, not dismissed. */
const inboxThread = (
  one: Pick<Conversation, "room" | "thread" | "done" | "dismissed">,
) =>
  one.thread !== "main" &&
  !isSmartInboxId(one.room) &&
  !one.done &&
  !one.dismissed;

/** The phone bar's tabs: Threads, the threads that the Inbox lists (its number is its red rows: a done or dismissed
 *  thread, or one of the smart Inbox, is in no tab); Salas, the mains of your rooms; DMs, the mains of your DMs and
 *  groups. The smart Inbox's own main is in none: it is no row of Salas or DMs. */
function tabOf(
  facts: Facts,
  one: Pick<Conversation, "room" | "thread" | "done" | "dismissed">,
) {
  if (one.thread !== "main") return inboxThread(one) ? "threads" : null;
  if (isSmartInboxId(one.room)) return null;
  return isConversation(facts, one.room) ? "dms" : "rooms";
}

function inScope(
  facts: Facts,
  scope: Scope,
  one: Pick<Conversation, "room" | "thread" | "done" | "dismissed">,
) {
  if (scope === "all") return tabOf(facts, one) !== null;
  if (typeof scope === "string") return tabOf(facts, one) === scope;
  if ("rooms" in scope) return scope.rooms.includes(one.room);
  if ("folder" in scope)
    return facts.rooms.get(one.room)?.rail_folder === scope.folder;
  return (
    one.room === scope.room &&
    (scope.thread === undefined || one.thread === scope.thread)
  );
}

/** A conversation's red number counts while a list shows it: a done or dismissed thread is on no list (not the Inbox,
 *  not its room's sidebar), so it is in no number, not even its room's. */
const counted = (one: Conversation) =>
  one.red > 0 && (one.thread === "main" || (!one.done && !one.dismissed));

/** The red number of a scope: the conversations unread for you there, 1 each. Every red number on screen is this one
 *  (the tabs, the rail, the tiles, the folders, the rows, the title, the favicon, the app's icon). */
export function badge(facts: Facts, scope: Scope) {
  let sum = 0;
  for (const one of facts.conversations.values())
    if (counted(one) && inScope(facts, scope, one)) sum += one.red;
  return sum;
}

export type ThreadRow = Conversation & { key: string; unread: boolean };

/** The open threads that a list shows in a scope, in the one order. Not a room's main, not the smart Inbox's threads,
 *  not a done or dismissed one, and not one that only the counts know. */
export function threadRows(facts: Facts, scope: Scope): ThreadRow[] {
  const rows: ThreadRow[] = [];
  for (const [key, one] of facts.conversations)
    if (one.listed && inboxThread(one) && inScope(facts, scope, one))
      rows.push({ ...one, key, unread: one.bold });
  return rows.sort(conversationOrder);
}

export type RoomRow = {
  room: RoomFacts;
  at: number;
  /** The room's red number: its conversations summed. */
  red: number;
  /** Its red number, or new messages in its main. */
  unread: boolean;
};

/** The room has something to read: its red number, or new messages in its main. "Marcar como lido" is on for it. */
export const roomUnread = (facts: Facts, room: string) =>
  badge(facts, { room }) > 0 || !!facts.conversations.get(`${room}/main`)?.bold;

/** The rooms that a list shows in a scope ("all", "rooms", "dms", a folder), in the one order. */
export function roomRows(facts: Facts, scope: Scope): RoomRow[] {
  const reds = new Map<string, number>();
  for (const one of facts.conversations.values())
    if (counted(one)) reds.set(one.room, (reds.get(one.room) ?? 0) + one.red);
  const rows: RoomRow[] = [];
  for (const room of facts.rooms.values()) {
    const main = {
      room: room.id,
      thread: "main",
      done: false,
      dismissed: false,
    };
    if (scope !== "all" && !inScope(facts, scope, main)) continue;
    const red = reds.get(room.id) ?? 0;
    rows.push({
      room,
      at: room.updated_at ?? 0,
      red,
      unread: red > 0 || !!facts.conversations.get(`${room.id}/main`)?.bold,
    });
  }
  return rows.sort(conversationOrder);
}

/** Your read point in a conversation. */
export const readPoint = (facts: Facts, room: string, thread: string) =>
  facts.conversations.get(`${room}/${thread}`)?.readId ?? 0;

/** The person has the app open (the person socket), or is in the open room. */
export const online = (server: Server, email: string) =>
  !!server.online[email] || !!server.room?.online?.includes(email);
