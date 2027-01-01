import { untrack } from "svelte";
import type { MeResult } from "../../../../shared/schemas";
import { threadRooms } from "../newThread";
import {
  carryText,
  defaultRoom,
  keepDraft,
  pickerGroups,
  rememberedRoom,
  type NewThreadTarget,
} from "../newThreadLauncher";

/** The room that the new thread goes to. From a room's + it is fixed; from the Inbox you pick it. */
export function createRoomChoice(
  launcher: () => {
    target: NewThreadTarget | null;
    me: MeResult;
    onScreen: string | null;
  },
) {
  let room = $state.raw<string | null>(null);
  /** The room the launcher opened on: the picker marks it "atual". */
  let initial = $state.raw<string | null>(null);
  let listOpen = $state.raw(false);
  let switched = $state.raw<{ room: string; key: string } | null>(null);
  const target = $derived(launcher().target);
  const rooms = $derived(threadRooms(launcher().me.books));
  const groups = $derived(pickerGroups(rooms));
  const fixed = () => (target?.mode === "room" ? target : null);
  const picked = () =>
    fixed() ? null : (rooms.find((one) => one.id === room) ?? null);

  // Opening: the Inbox's launcher comes back on the room that Esc kept (its draft has text), else on the room on screen.
  const start = () => {
    if (!target) return;
    const kept = rememberedRoom();
    const back = rooms.some((one) => one.id === kept) ? kept : null;
    initial =
      target.mode === "room"
        ? target.room
        : defaultRoom(rooms, launcher().onScreen);
    room = target.mode === "room" ? target.room : (back ?? initial);
    listOpen = false;
    switched = null;
  };
  $effect(() => {
    void target;
    untrack(start);
  });

  return {
    /** The room of a room's +, which you cannot change. */
    get fixed() {
      return fixed();
    },
    /** The room's id. */
    get room() {
      return fixed()?.room ?? room;
    },
    get initial() {
      return initial;
    },
    /** The picked room; null for a fixed one. */
    get picked() {
      return picked();
    },
    get title() {
      return fixed()?.title ?? picked()?.title ?? "";
    },
    get rooms() {
      return rooms;
    },
    /** The list's two groups: Recentes and Outras salas. */
    get groups() {
      return groups;
    },
    get listOpen() {
      return listOpen;
    },
    set listOpen(next) {
      listOpen = next;
    },
    /** For a moment after a change: the header says the room, and the keys that did it. */
    get switched() {
      return switched;
    },
    /** The launcher closes: the Inbox's comes back on this room while its draft has text. */
    leave() {
      if (!fixed()) keepDraft(launcher().me.email, room);
      listOpen = false;
    },
    pick(id: string, key: string) {
      carryText(launcher().me.email, room, id);
      room = id;
      listOpen = false;
      const shown = { room: id, key };
      switched = shown;
      setTimeout(() => {
        if (switched === shown) switched = null;
      }, 1600);
    },
  };
}
export type RoomChoice = ReturnType<typeof createRoomChoice>;
