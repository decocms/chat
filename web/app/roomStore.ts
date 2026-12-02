import { writable, get } from "svelte/store";

// Book's WebSocket owns room state. Yjs owns document text only; it is not a
// second source of truth for tasks, messages, members or epics.
// The reducer itself is pure and shared with the CLI (shared/replica/reduce.ts); this file keeps the Svelte store.
import type { Room, RoomEvent } from "../../shared/room";
import { reduceRoom } from "../../shared/replica/reduce";
export type * from "../../shared/room";
export {
  countsAsUnread,
  mergeFiles,
  readThread,
  reduceRoom,
} from "../../shared/replica/reduce";

export function createRoomStore() {
  const store = writable<Room | null>(null);
  return {
    subscribe: store.subscribe,
    get: () => get(store),
    replace: store.set,
    apply(event: RoomEvent, id: string) {
      store.update((current) => reduceRoom(current, event, id));
      return get(store);
    },
  };
}
