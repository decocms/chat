import { isRecorder, type CallLine } from "../../../../shared/call";
import type { CallPeer, Room } from "../../../../shared/room";
import type { ChatBridge, ChatMessage } from "../../../app/chatTypes";

/** Who is in the room's call, without the recorder. */
export const callPeople = (room: Room): CallPeer[] =>
  (room.call ?? []).filter((peer) => !isRecorder(peer.email));

export const isInCall = (people: readonly CallPeer[], email: string) =>
  people.some((peer) => peer.email === email);

/** The ring of this line's call, while it rings you. It ends at its time even when no word comes (a lost notice). */
export const ringingMe = (room: Room, message: ChatMessage, now: number) =>
  room.ring &&
  room.ring.to === room.me &&
  room.ring.from === message.author &&
  room.ring.until > now
    ? room.ring
    : null;

const MARK = "\u0000";
/** The line's sentence, split where the name is: the name goes in bold. */
export function callSentence(
  line: CallLine,
  message: ChatMessage,
  room: Room,
  vb: ChatBridge,
) {
  const first = (email: string) => vb.name(email).split(/\s+/)[0] ?? email;
  const mine = message.author === room.me;
  const other = () =>
    room.members.find((email) => email !== message.author) ?? "";
  const split = (text: string, name: string) => {
    const [before, after] = text.split(MARK);
    return { before, name, after };
  };
  if (line.state !== "missed")
    return split(
      vb.t("{name} iniciou uma call.", { name: MARK }),
      mine ? vb.t("Você") : first(message.author),
    );
  return mine
    ? split(vb.t("{name} não atendeu.", { name: MARK }), first(other()))
    : split(
        vb.t("Você perdeu uma call de {name}.", { name: MARK }),
        first(message.author),
      );
}

/** How long the call was. */
export const callLength = (vb: ChatBridge, minutes: number) =>
  vb.t("Call de {n} min", { n: minutes });
