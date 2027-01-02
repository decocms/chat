import { isChatChannelId } from "../../../../shared/dm";
import type { Room } from "../../../../shared/room";
import type { Translate } from "../../../lib/translate";
import { isGroupBook } from "../../room-scope/groupBook";
import { dmPeer } from "../../room-scope/model";
import { mapPlaces } from "../model";
import type { PhoneRoomMapProps } from "./types";

/** A DM or a group: a conversation, with no room around it. */
export const isConversation = ({ book }: Room) =>
  !!book.dm || isGroupBook(book);
/** A DM, a group, the smart Inbox and the receive-only room have no threads list. */
export const hasThreads = (room: Room, solo: boolean) =>
  !isConversation(room) && !solo && !isChatChannelId(room.id);

/** "Ligar para Ana" in a DM, else "Iniciar chamada". */
export function callLabel(room: Room, t: Translate) {
  const peer = dmPeer(room);
  if (!peer) return t("Iniciar chamada");
  const name = room.names?.[peer] ?? peer.split("@")[0] ?? "";
  return t("Ligar para {name}", { name: name.split(" ")[0] ?? "" });
}

/** Where the drawer goes in this room. */
export function roomPlaces(
  { at, header, onnewthread, onstartcall, panes, solo }: PhoneRoomMapProps,
  en: boolean,
) {
  const { room } = header,
    conversation = isConversation(room);
  return mapPlaces({
    panes,
    threads: hasThreads(room, solo),
    chat: at.t(conversation || solo ? "Conversa" : "Chat da sala"),
    thread: header.thread,
    here: at.here,
    starts: !!onnewthread,
    call: conversation && onstartcall ? callLabel(room, at.t) : null,
    en,
  });
}
