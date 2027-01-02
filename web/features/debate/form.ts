import type { Epic, Room } from "../../../shared/room";
import { createCell } from "../../lib/cell.svelte";

/** "Liberar conversa": the thread whose form is open, one form for the room (RoomDialogs). Empty: closed. The thread
 *  menus (ThreadMenu, the phone's ⋮ and map, the tablet's ⋮) open it. */
export const debateForm = createCell("");
export const openDebate = (thread: string) => debateForm.set(thread);

/** You can open a debate on this thread: a thread of a room you are in, not done, with no debate open. */
export const canDebate = (room: Room, epic: Epic | undefined) =>
  !!epic &&
  !epic.done &&
  (!epic.debate || !!epic.debate.end) &&
  room.members.includes(room.me);

/** The agents that wrote in the thread (in the messages this device has): the form's default participants. */
export const threadAgents = (room: Room, thread: string) => [
  ...new Set(
    room.messages
      .filter((m) => m.thread === thread && m.kind === "agent" && m.agent_id)
      .map((m) => m.agent_id!),
  ),
];

/** Minutes left of an open debate at `now`, at least 0. */
export const minutesLeft = (
  debate: { at: number; minutes: number },
  now: number,
) =>
  Math.max(0, Math.ceil((debate.at + debate.minutes * 60_000 - now) / 60_000));

/** The debate's agent messages: the room's count, or more when this device already has newer agent messages. */
export const usedNow = (
  room: Room,
  thread: string,
  debate: NonNullable<Epic["debate"]>,
) =>
  Math.max(
    debate.used,
    room.messages.filter(
      (m) =>
        m.thread === thread &&
        m.kind === "agent" &&
        m.agent_kind !== "webhook" &&
        m.ts >= debate.at,
    ).length,
  );
