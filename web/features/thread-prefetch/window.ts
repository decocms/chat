// The pure rules of a saved thread window: how it takes what is read, and how it goes into the open room.
import type { Ack, Message, Room } from "../../../shared/room";
import { reduceRoom } from "../../../shared/replica/reduce";
import { forOtherView, privateForOther } from "../../../shared/replica/privacy";
import type { MessagesByIds } from "../../../shared/replica/sync";
import type { ThreadWindow } from "./store";

/** Messages one window keeps: the live ones join it, so it is more than a page. */
export const WINDOW_MAX = 100;

export const ackKey = (a: Ack) => `${a.msg_id}|${a.agent ?? a.email}`;
const byId = (a: Message, b: Message) => a.id - b.id;

/** The window after a read of some of its room's messages: a message of the thread joins or replaces its copy, one
 *  that moved away or is not there for you any more goes. The same object when nothing in it changed. */
export function takeRead(
  window: ThreadWindow,
  read: MessagesByIds,
): ThreadWindow {
  const rows = new Map(window.messages.map((m) => [m.id, m]));
  const first = window.messages[0]?.id ?? 0;
  let changed = false;
  for (const id of read.missing) changed = rows.delete(id) || changed;
  for (const m of read.messages) {
    if (m.thread !== window.thread) changed = rows.delete(m.id) || changed;
    // An older one than the window's first would leave a gap before it.
    else if (m.id > first) {
      rows.set(m.id, m);
      changed = true;
    }
  }
  if (!changed) return window;
  const messages = [...rows.values()].sort(byId).slice(-WINDOW_MAX);
  const fresh = new Map(read.acks.map((a) => [ackKey(a), a]));
  const here = new Set(messages.map((m) => m.id));
  return {
    ...window,
    messages,
    acks: [
      ...window.acks.filter((a) => !fresh.has(ackKey(a))),
      ...fresh.values(),
    ].filter((a) => here.has(a.msg_id)),
  };
}

/** The room with the window's messages that it lacks, or the same room when there is none to add or they may not
 *  touch: a gap must never look like continuous history. The room's own copy of a message always wins. */
export function fillRoom(room: Room, window: ThreadWindow): Room {
  const newest = window.messages.at(-1)?.id;
  if (window.account !== room.me || window.room !== room.id || !newest)
    return room;
  if (room.full?.includes(window.thread)) return room;
  const have = new Set<number>();
  let last = 0;
  for (const m of room.messages) {
    have.add(m.id);
    if (m.thread === window.thread) last = Math.max(last, m.id);
  }
  // The room has newer lines of the thread and not the window's newest: lines between the two can be missing.
  if (last > newest && !have.has(newest)) return room;
  // Never past the room's newest message: the room resumes from it, so a newer one here would hide what came between.
  const top = room.messages.at(-1)?.id ?? 0;
  const add = window.messages
    .filter((m) => m.id <= top && !have.has(m.id))
    .map((m) => (privateForOther(room, m) ? forOtherView(m) : m));
  if (!add.length) return room;
  const next = reduceRoom(
    room,
    { t: "older", thread: window.thread, messages: add, more: true },
    room.id,
  )!;
  const known = new Set((room.acks ?? []).map(ackKey));
  const added = new Set(add.map((m) => m.id));
  const acks = window.acks.filter(
    (a) => added.has(a.msg_id) && !known.has(ackKey(a)),
  );
  return acks.length
    ? { ...next, acks: [...(next.acks ?? []), ...acks] }
    : next;
}

/** What the check of a drawn window does to the room: its messages as the server has them now. `before` is the room
 *  as the check started: a message that changed meanwhile is newer than the read and stays. */
export function checkEvents(
  before: Room,
  now: Room,
  page: { thread: string; messages: readonly Message[]; acks: readonly Ack[] },
) {
  const was = new Map(before.messages.map((m) => [m.id, m]));
  const is = new Map(now.messages.map((m) => [m.id, m]));
  // A newer line than the room had comes with its own event (it can notify you): not from here.
  const top = before.messages.at(-1)?.id ?? 0;
  const missing = page.messages.filter((m) => m.id < top && !is.has(m.id));
  const changed = page.messages.filter((m) => {
    const mine = is.get(m.id);
    return mine && mine === was.get(m.id) && !same(mine, m);
  });
  const known = new Map((before.acks ?? []).map((a) => [ackKey(a), a]));
  const current = new Map((now.acks ?? []).map((a) => [ackKey(a), a]));
  const acks = page.acks.filter((a) => {
    const mine = current.get(ackKey(a));
    return (
      mine === known.get(ackKey(a)) &&
      (!mine || JSON.stringify(mine) !== JSON.stringify(a))
    );
  });
  return { missing, changed, acks };
}
/** Only what sync.ts messageEvents can change. */
const shown = (m: Message) =>
  JSON.stringify([
    m.thread,
    m.deleted ?? null,
    m.deleted ? "" : m.text, // raw-text: compares two stored texts
    m.edited ?? null,
    m.reactions ?? {},
    m.choices ?? null,
    m.card ?? null,
  ]);
const same = (a: Message, b: Message) => shown(a) === shown(b);
