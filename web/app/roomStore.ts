// Book's WebSocket owns room state. Yjs owns document text only; it is not a
// second source of truth for tasks, messages, members or epics.
// The reducer itself is pure and shared with the CLI (shared/replica/reduce.ts); this file keeps
// the room that it gave last, for the browser tests (the app keeps its own in root-room/session.ts).
import type { Room, RoomEvent } from "../../shared/room";
import { reduceRoom } from "../../shared/replica/reduce";
export type * from "../../shared/room";
export { readThread, reduceRoom } from "../../shared/replica/reduce";

export function createRoomStore() {
  let room: Room | null = null;
  return {
    get: () => room,
    apply: (event: RoomEvent, id: string) =>
      (room = reduceRoom(room, event, id)),
  };
}
