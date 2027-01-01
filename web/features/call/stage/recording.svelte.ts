import type { CallPeer, Room } from "../../../../shared/room";
import { isRecording } from "../people";
import type { CallView } from "../session";

/** How long a recorded room's call can be without its recorder before the warning shows. */
const RECORDER_GRACE_MS = 45_000;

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

/** In a room whose calls are recorded, a call without the recorder is a problem to see. The recorder takes some
 *  seconds to join, so the warning waits. */
export function createRecordingMark(
  room: () => Room,
  people: () => readonly CallPeer[],
  view: () => CallView,
) {
  let waited = $state.raw(false);
  const recording = $derived(isRecording(room().call));
  const mark = $derived(markOf(room(), people(), waited));
  $effect(() => {
    if (view().phase !== "in" || recording) {
      waited = false;
      return;
    }
    const timer = setTimeout(() => {
      waited = true;
    }, RECORDER_GRACE_MS);
    return () => clearTimeout(timer);
  });
  return {
    get mark() {
      return mark;
    },
  };
}
