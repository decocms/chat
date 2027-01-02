import { isChatChannelId } from "../../../../shared/dm";
import type { Room } from "../../../../shared/room";
import type { Translate } from "../../../lib/translate";
import { isGroupBook } from "../../room-scope/groupBook";
import { dmPeer } from "../../room-scope/model";
import { mapPlaces } from "../model";
import type { PhoneRoomMapProps } from "./types";

/** Where the map goes in this room. */
export function roomPlaces(
  { at, header, panes, solo }: PhoneRoomMapProps,
  en: boolean,
) {
  const { book, id } = header.room,
    conversation = !!book.dm || isGroupBook(book);
  return mapPlaces({
    panes,
    threads: !conversation && !solo && !isChatChannelId(id),
    chat: at.t(conversation || solo ? "Conversa" : "Chat da sala"),
    thread: header.thread,
    here: at.here,
    en,
  });
}

/** "Ligar para Ana" in a DM, else "Iniciar chamada". */
export function callLabel(room: Room, t: Translate) {
  const peer = dmPeer(room);
  if (!peer) return t("Iniciar chamada");
  const name = room.names?.[peer] ?? peer.split("@")[0] ?? "";
  return t("Ligar para {name}", { name: name.split(" ")[0] ?? "" });
}
