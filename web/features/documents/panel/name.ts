import type { Room } from "../../../../shared/room";

/** The doc on screen: the thread's own, or the room's (the … menu switches). */
export const documentName = (room: Room, epicId: string | null) =>
  (epicId && room.epics.find(({ id }) => id === epicId)?.title) ||
  room.book.title ||
  "deco.chat";
