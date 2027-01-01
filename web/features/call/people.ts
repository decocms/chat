import { isRecorder } from "../../../shared/call";
import type { CallPeer, Room } from "../../../shared/room";

// Who is in a call. The recorder is in the call's list and is not a person: it shows as the "recording" mark.
export const peopleIn = (peers: readonly CallPeer[] | undefined) =>
  (peers ?? []).filter((peer) => !isRecorder(peer.email));
export const isRecording = (peers: readonly CallPeer[] | undefined) =>
  (peers ?? []).some((peer) => isRecorder(peer.email));
/** "Ana, Bruno". */
export const namesOf = (
  people: readonly CallPeer[],
  name: (email: string) => string,
) => people.map((peer) => name(peer.email)).join(", ");
/** A person's first name in the room. */
export const firstName = (room: Room, email: string) =>
  (room.names?.[email] ?? email.split("@")[0] ?? "").split(/\s+/)[0] ?? "";
export const without = (people: readonly CallPeer[], email: string) =>
  people.filter((peer) => peer.email !== email);
