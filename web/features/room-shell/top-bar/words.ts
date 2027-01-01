import { localTimes } from "../../chat/time";
import { threadTitle } from "../../room-sidebar/model";
import { roomSubtitle } from "../phoneSubtitle";
import type { HeaderPlace } from "./place.svelte";
import type { RoomHeaderProps, Translate } from "./types";

/** Phone title: the most important line first. In a thread, its title, and under it the room with the epic's progress
 *  (Gimenes #3739). In a room's main thread, the room's icon and name on one line, like a DM's face and name (Gimenes
 *  #5919, #5923). A rename in flight shows at once (RoomMutations), as in the sidebar. */
export function phoneTitle(
  { conversation, epic, room, thread }: HeaderPlace,
  { owner }: RoomHeaderProps["header"],
) {
  const open =
    !conversation &&
    (epic ? localTimes(owner.drawn(epic).title) : threadTitle(room, thread));
  return open || room.book.title;
}
/** The line under the title, or beside the room's name over a thread's. Phone, one bar (B, Gimenes #6016, #6030,
 *  #6052): a room's main thread has the room's subtitle, and a thread its progress. */
export function phoneSubtitle(
  place: HeaderPlace,
  agentsOnline: number,
  t: Translate,
) {
  const { conversation, epic, group, main, peer, room, soloMain } = place;
  if (soloMain) return t("Seu Inbox · resumo só seu");
  if (room.book.dm)
    return peer && room.online.includes(peer) ? t("online") : "";
  if (
    (group && main) ||
    (!conversation && threadTitle(room, place.thread) === undefined)
  )
    return roomSubtitle(room, agentsOnline, t);
  if (!epic?.tasks.length) return "";
  return t("{done} de {total} tarefas", {
    done: epic.tasks.filter((task) => task.done).length,
    total: epic.tasks.length,
  });
}
export function callLabel({ peer, room }: HeaderPlace, t: Translate) {
  const name = peer
    ? (room.names?.[peer] ?? peer.split("@")[0] ?? "").split(" ")[0]
    : "";
  return name ? t("Ligar para {name}", { name }) : t("Iniciar chamada");
}
