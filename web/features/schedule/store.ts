import { writable, type Readable } from "svelte/store";
import type { RoomEvent } from "../../../shared/room";
import type { ScheduledItem } from "../../../shared/schedule";

/**
 * Your scheduled messages, by person and room, as the room last told them. In memory only: they are not a part of the
 * room's copy (shared/replica), which this browser keeps. `stale`: the room has a newer list, or this page has none
 * yet, so the composer asks for it (`schedule.list`).
 */
export type ScheduledRoom = {
  items: readonly ScheduledItem[];
  rev: number;
  stale: boolean;
  /** Changes each time the list is needed again: a request that failed is made again. */
  ask: number;
};
const EMPTY: ScheduledRoom = { items: [], rev: -1, stale: true, ask: 0 };
export const scheduledKey = (account: string, room: string) =>
  `${account}\n${room}`;

export function createScheduledStore() {
  const state = writable<ReadonlyMap<string, ScheduledRoom>>(new Map());
  const put = (key: string, next: (room: ScheduledRoom) => ScheduledRoom) =>
    state.update((all) => {
      const before = all.get(key) ?? EMPTY,
        after = next(before);
      return after === before ? all : new Map(all).set(key, after);
    });
  return {
    state: { subscribe: state.subscribe } as Readable<
      ReadonlyMap<string, ScheduledRoom>
    >,
    /** The room's `scheduled` event: the list (the answer to a command), or only that there is a newer one. */
    receive(key: string, event: Extract<RoomEvent, { t: "scheduled" }>) {
      put(key, (room) =>
        event.items
          ? event.rev < room.rev
            ? room
            : { ...room, items: event.items, rev: event.rev, stale: false }
          : event.rev > room.rev
            ? { ...room, stale: true, ask: room.ask + 1 }
            : room,
      );
    },
    /** The room was read again (it opened, or the connection came back): a live event can be lost in between. */
    expire(key: string) {
      put(key, (room) => ({ ...room, stale: true, ask: room.ask + 1 }));
    },
  };
}
export const scheduled = createScheduledStore();
export const scheduledRoom = (
  all: ReadonlyMap<string, ScheduledRoom>,
  key: string,
) => all.get(key) ?? EMPTY;

/** What the composer of a thread shows: its own, the failed ones first. A failed one whose thread is gone has no other
 *  place, so the room's main has it. */
export function scheduledHere(
  items: readonly ScheduledItem[],
  thread: string,
  hasThread: (thread: string) => boolean,
): ScheduledItem[] {
  const failed = (item: ScheduledItem) => item.state === "failed";
  return items
    .filter(
      (item) =>
        item.thread === thread ||
        (thread === "main" && failed(item) && !hasThread(item.thread)),
    )
    .sort((a, b) => Number(failed(b)) - Number(failed(a)) || a.at - b.at);
}
