import type { CallPeer, Room } from "../../../../shared/room";
import { isRecording } from "../people";
import { createRecorderWait } from "../recorderWait.svelte";
import type { CallView } from "../session";

/** What the stage says about the call's recording:
 *  - recording: it is recorded.
 *  - ask: a DM's call is recorded only when both say yes (Book.callConsent), and I did not answer yet.
 *  - declined: one of us said no. waiting: the other one did not answer yet.
 *  - off: this room's calls are not recorded.
 *  - missing: it should be recorded, and it is not. */
export type RecordingMark =
  "recording" | "ask" | "declined" | "waiting" | "off" | "missing" | null;

function markOf(
  room: Room,
  people: readonly CallPeer[],
  waited: boolean,
): RecordingMark {
  if (isRecording(room.call)) return "recording";
  if (room.book.dm && room.callRecorded && !room.noRecord) {
    const { yes, no } = room.consent ?? { yes: [], no: [] };
    if (no.length) return "declined";
    if (!yes.includes(room.me)) return "ask";
    if (!people.every((peer) => yes.includes(peer.email))) return "waiting";
  }
  // A person alone in a call is not recorded, and gets no warning.
  if (people.length <= 1) return null;
  if (room.noRecord) return "off";
  return room.callRecorded && waited ? "missing" : null;
}

/** The mark of my call. The server asks for the recorder when the second person comes, or when both said yes: the wait
 *  for it starts there. */
export function createRecordingMark(
  room: () => Room,
  people: () => readonly CallPeer[],
  view: () => CallView,
) {
  const wait = createRecorderWait(
    () => view().phase === "in" && markOf(room(), people(), true) === "missing",
  );
  const mark = $derived(markOf(room(), people(), wait.over));
  return {
    get mark() {
      return mark;
    },
  };
}
