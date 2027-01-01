// Book's WebSocket owns room state. Yjs owns document text only; it is not a
// second source of truth for tasks, messages, members or epics.
// The reducer itself is pure and shared with the CLI (shared/replica/reduce.ts); `createRoomStore` keeps one room of
// it for the browser checks (scripts/application-browser.ts). The app's open room is root-room/session.ts.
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
