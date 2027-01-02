import { pillMemory } from "../../list-pills/memory";
import { ROOM_PILL_IDS, type RoomPill } from "../../list-pills/model";
import type { InboxListProps } from "./types";

/**
 * The pills (version B; Gimenes, deco.chat df22340d msgs 4726, 4745): Pra você and Todas (the room's chips, inboxChips)
 * and Não lidas (the room's threads with something new for you, list-pills/model.ts). A room opens on "Pra você"
 * (Pamela, deco.chat b1e9be13fb69 thread c0078524, m6025), also when it has nothing for you: its empty state points to
 * Todas. Once you click a pill in a room, that room opens on it, after a reload too (Gimenes, 2026-12-22;
 * list-pills/memory.ts).
 */
export function createRoomPill(props: () => InboxListProps) {
  let picks = $state.raw(0);
  function picked(): RoomPill {
    void picks;
    return pillMemory.room(props().room.id, ROOM_PILL_IDS);
  }
  const active = $derived.by(picked);
  return {
    get active() {
      return active;
    },
    pick(key: RoomPill) {
      pillMemory.saveRoom(props().room.id, key);
      picks++;
    },
  };
}
